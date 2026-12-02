"use strict";

function renderMigration(container, result) {
  const titles = {projects: "Проекты", users: "Пользователи", issues: "Задачи",
    comments: "Комментарии", history: "События истории", acl: "Правила доступа"};
  const matches = result.checks.filter(row => row.ok).length;
  const accepted = matches === result.checks.length && result.duplicates === 0;
  const evidence = document.createDocumentFragment();
  evidence.append(capNode("h2", "Решение о переключении"),
    capNode("p", result.outcome, "callout " + (accepted ? "pass" : "fail")),
    capFacts([["Куда идут записи", result.active],
      ["Групп данных прошли сверку", matches + " из " + result.checks.length],
      ["Повторов устойчивого ключа в целевой сущности", result.duplicates]]));

  if (result.differences.length) {
    evidence.append(capNode("h3", "Какая запись остановила переход"));
    for (const diff of result.differences) {
      evidence.append(capNode("p", titles[diff.kind] + " · " + diff.key + ". " + diff.detail, "callout fail"));
    }
    if (result.differences.some(diff => diff.kind === "acl"))
      evidence.append(capNode("p", "Одна строка выдаёт одному участнику право на конкретный проект. Замена READ на EDIT сохраняет число строк, но разрешает участнику менять задачи. Правила надо сверять по проекту, участнику и разрешённому действию."));
  }

  if (result.replayEvidence) {
    const replay = result.replayEvidence;
    evidence.append(capNode("h3", "Что сохранилось после обрыва"),
      capNode("p", "Вторая задача и её комментарий попали в незавершённую транзакцию. После открытия обеих баз проверили наличие этих записей и повторили перенос последней подтверждённой задачи."),
      capFacts([["Контрольная точка после перезапуска", replay.checkpoint],
        ["Строк второй задачи / её комментария", replay.partialIssues + " / " + replay.partialComments],
        ["Связей ключей до / после повтора", replay.beforeMappings + " / " + replay.afterMappings],
        ["Каждый прежний ID сохранился", replay.sameMappings ? "Да" : "Нет"]]));
  }

  if (result.returnEvidence) {
    const back = result.returnEvidence;
    evidence.append(capNode("h3", "Судьба комментария после переключения"),
      capNode("p", "В исходном снимке было " + result.snapshot.comments + " комментария. Пока запись шла в Eva, участник проекта добавил комментарий " + back.commentKey + ". Перед возвратом исполнитель приостановил запись и применил журнал изменений к Jira."),
      capFacts([["Комментарий подтверждён в Eva", back.acceptedInEva ? "Да" : "Нет"],
        ["Добавлено в Jira первым проходом", back.appliedToJira],
        ["Добавлено повторным проходом", back.replayInserted],
        ["Комментариев в Jira / Eva после сверки", result.totals.sourceComments + " / " + result.totals.targetComments],
        ["Итоговая сверка пройдена", back.verified ? "Да" : "Нет"]]));
  }

  const tableRows = result.checks.map(row => [
    titles[row.kind], row.sourceCount, row.targetCount,
    row.ok ? "Совпало" : "Пропущено " + row.missing + ", лишних " + row.extra + ", изменено " + row.changed + ".",
  ]);
  evidence.append(capNode("h3", "Что сравнивали в двух базах"),
    capNode("p", "Стабильный ключ связывает две записи одной сущности. Сверка проверяет владельца и проект задачи, авторов комментариев, порядок событий и права. Числовые ID Eva переводятся обратно в исходные ключи."),
    capTable("Итог по каждой группе", ["Данные", "Jira", "Eva", "Сверка"], tableRows));

  const maps = result.mapping.map(row => [titles[row.kind], row.source, row.target]);
  evidence.append(capDetails("Таблица соответствия ключей",
    capNode("p", "У каждой группы свои числовые ID в Eva. Например, проект №1 и задача №1 могут существовать одновременно."),
    capTable("Сохранённые соответствия", ["Группа", "Устойчивый ключ", "ID в Eva"], maps)));

  const phases = capNode("ol", undefined, "steps");
  for (const phase of result.phases) {
    const step = capNode("li");
    step.append(capNode("strong", phase.title), capNode("p", phase.detail));
    phases.append(step);
  }
  const checkpoints = result.checkpoints.map(row => [row.stage, row.value]);
  evidence.append(capDetails("Хронология и контрольные точки", phases,
    capTable("Последняя подтверждённая задача", ["Событие", "Номер порции"], checkpoints)));
  container.replaceChildren(evidence);
}
