def fuse(lexical_ids, dense_ids):
    # ID в каждом списке уже упорядочены от лучшего к худшему.
    scores = {}
    for ranking in (lexical_ids, dense_ids):
        for rank, key in enumerate(ranking, start=1):
            scores[key] = scores.get(key, 0) + 1 / (10 + rank)
    return sorted(scores, key=lambda key: -scores[key])


def pack(candidates, budget):
    # Кандидаты уже прошли повторное ранжирование.
    # Здесь единица бюджета — слово между пробелами.
    chosen = []
    for item in candidates:
        size = item["words"]
        if size <= budget:
            chosen.append(item["id"])
            budget -= size
    return chosen
