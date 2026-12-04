"""Поиск по двум индексам и локальный извлекатель фактов с проверяемой цитатой."""
import json
import math
import re
from collections import Counter

import numpy as np
from pipeline import fuse, pack


def terms(text):
    return [t for t in re.findall(r"[а-яёa-z0-9]+", text.lower())
            if t not in {"в", "и", "за", "на", "от", "из", "во", "для", "как", "до", "по"}]


def documents(source):
    result = []
    for line in source.splitlines():
        if line.startswith("# "):
            result.append([line[2:].strip(), []])
        elif line.strip() and result:
            result[-1][1].append(line.strip())
        elif line.strip():
            raise ValueError("Начни справочник с заголовка «# Название».")
    if not result or any(not title or not lines for title, lines in result):
        raise ValueError("У каждого документа должны быть заголовок и текст.")
    return [(title, "\n".join(lines)) for title, lines in result]


def split(docs, width, overlap):
    chunks = []
    for d, (title, text) in enumerate(docs, 1):
        tokens = list(re.finditer(r"\S+", text))
        for first in range(0, len(tokens), width-overlap):
            stop = min(first+width, len(tokens))
            a, b = tokens[first].start(), tokens[stop-1].end()
            chunk = text[a:b]
            chunks.append(dict(id=f"D{d}[{first}:{stop}]", title=title, text=chunk, words=stop-first,
                               doc=d, left=a, right=b))
            if stop==len(tokens):
                break
    return chunks


def bm25(query, rows):
    docs = [Counter(row) for row in rows]
    mean_len = sum(map(len, rows))/len(rows) or 1.
    scores = np.zeros(len(rows))
    for term in set(query):
        df = sum(term in doc for doc in docs)
        idf = math.log1p((len(docs)-df+.5)/(df+.5))
        for i, (tf, row) in enumerate(zip(docs, rows)):
            f = tf[term]
            scores[i] += idf*f*2.2 / (f+1.2*(.25+.75*len(row)/mean_len))
    return scores


def latent(query, rows):
    # Короткие фразы задают совместную встречаемость близких формулировок.
    examples = ["график расписание касса кассы часы", "закрывается закрытие закрывают заканчивает работу",
                "открывается открытие открывают начинает работу", "сдать вернуть возврат билета билет",
                "сколько минут срок возврат сеанс", "машина парковка стоянка", "помощь оператор поддержка"]
    train = rows + [terms(s) for s in examples]
    vocab = sorted({word for row in train for word in row})
    if not vocab: return np.zeros(len(rows))
    index = {w:i for i,w in enumerate(vocab)}
    def vector(row):
        v = np.zeros(len(vocab))
        for word in row:
            if word in index: v[index[word]] += 1
        return v
    counts = np.array([vector(r) for r in train])
    idf = np.log((1+len(train))/(1+(counts>0).sum(axis=0)))+1
    matrix = counts*idf
    _, _, axes = np.linalg.svd(matrix, full_matrices=False)
    basis = axes[:min(8,len(axes))].T
    docs, q = matrix[:len(rows)]@basis, (vector(query)*idf)@basis
    return docs@q / np.maximum(1e-12, np.linalg.norm(docs,axis=1)*np.linalg.norm(q))


def intent(question):
    q = " ".join(terms(question))
    if re.search(r"парков|стоянк", q): return None
    sites = re.findall(r"\b(?:север|юг)\b", q)
    close = re.search(r"закры|заканчива|скольких", q)
    opening = re.search(r"открыва|открыти|откро|начинает", q)
    if len(set(sites))==1 and bool(close)!=bool(opening) and "касс" in q:
        verb = "закрывается" if close else "открывается"
        return (rf"Касса {sites[0]} {verb} в ((?:[01]\d|2[0-3]):[0-5]\d)\.", [sites[0],verb])
    if re.search(r"вернуть|возврат|сдать",q) and "билет" in q:
        return (r"Возврат билета доступен за (\d{1,4} минут) до сеанса\.", ["возврат","билета","минут"])
    return None


def valid_ids(value, allowed):
    if (not isinstance(value,list) or any(not isinstance(x,str) or x not in allowed for x in value)
            or len(value)!=len(set(value))):
        raise ValueError("Верни список уникальных ID из переданных кандидатов.")
    return value


def run(cfg):
    source=cfg["source"]
    width, overlap, budget = (cfg[k] for k in ("width","overlap","budget"))
    if not (4<=width<=32 and 0<=overlap<width and 0<=budget<=80): raise ValueError("Проверь ширину окна, перекрытие и бюджет.")
    if len(source)>2400 or not cfg["question"].strip(): raise ValueError("Введи вопрос и справочник до 2400 символов.")
    docs=documents(source)
    chunks=split(docs,width,overlap)
    if len(chunks)>100: raise ValueError("Получилось больше 100 фрагментов. Уменьши перекрытие или увеличь окно.")
    lookup={c["id"]:c for c in chunks}
    q=terms(cfg["question"])
    rows=[terms(c["text"]) for c in chunks]
    lex,sem=bm25(q,rows),latent(q,rows)
    def ranking(scores):
        return [chunks[i]["id"] for i in np.argsort(-scores,kind="stable") if scores[i]>1e-8][:6]
    lrank,drank=ranking(lex),ranking(sem)
    merged=valid_ids(fuse(lrank.copy(),drank.copy()),set(lrank+drank))[:6]
    task=intent(cfg["question"])
    def coverage(key):
        return sum(w in terms(lookup[key]["text"]) for w in task[1]) if task else 0
    ranked=sorted(merged,key=lambda k:-coverage(k)) if cfg["rerank"] else merged[:]
    chosen=valid_ids(pack([dict(lookup[k]) for k in ranked],budget),set(ranked))
    if sum(lookup[k]["words"] for k in chosen)>budget: raise ValueError("Выбранные фрагменты превысили бюджет контекста.")
    # Ответ принимается только из полного предложения внутри переданного окна.
    evidence={}
    if task:
        for key in chosen:
            c=lookup[key]
            for match in re.finditer(task[0],c["text"],re.I):
                pos=c["left"]+match.start()
                before=docs[c["doc"]-1][1][:pos].rstrip()
                if not before or before.endswith((".","!","?")):
                    evidence.setdefault(match[1],dict(id=key,quote=match[0]))
    state="answer" if len(evidence)==1 else "conflict" if evidence else "missing"
    answer=next(iter(evidence)) if state=="answer" else None
    trace=[dict(id=k,doc=lookup[k]["doc"],left=lookup[k]["left"],right=lookup[k]["right"],words=lookup[k]["words"],
                lex=lrank.index(k)+1 if k in lrank else None,dense=drank.index(k)+1 if k in drank else None,
                fused=merged.index(k)+1,selected=k in chosen) for k in ranked]
    return dict(state=state,answer=answer,evidence=list(evidence.values()),context=chosen,trace=trace,docs=docs,total=len(chunks))


if __name__=="__main__":
    print("\nRAG_RESULT="+json.dumps(run(json.loads(input())),ensure_ascii=False))
