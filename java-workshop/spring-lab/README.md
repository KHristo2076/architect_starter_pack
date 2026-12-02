# Собери кассу TicketFlow

Для работы с исходниками нужны JDK 21 и Maven. Выполняй команды в папке с pom.xml. Сервис в основном курсе уже запущен на порту 18767. Локальную копию можно менять независимо.

1. Собери проект и запусти тесты: `mvn package`.
2. Запусти свою версию: `java -jar target/spring-lab-1.0.jar --server.port=18080`. Открой http://127.0.0.1:18080/ и попробуй A1 дважды, затем Z9 и незаконченный JSON.
3. Останови локальный запуск и повтори с аргументом `--spring.profiles.active=rehearsal`. Проверь поле office успешной брони.
4. Допиши в BookingControllerTest проверку конфликта. Подготовь сервис через when(service.reserve("A1")).thenThrow(new BookingService.SeatTaken()), отправь корректный POST и проверь 409 и JSON-поле code. Запусти `mvn -Dtest=BookingControllerTest test`. Проверь чувствительность теста: временно поменяй статус conflict в BookingErrors на BAD_REQUEST и убедись, что тест упал. Верни CONFLICT.
5. В BookingHttpTest добавь проверку: другой клиент с новой cookie может занять A1 в своём учебном зале. Затем запусти `mvn test`. Учебный журнал хранится в памяти HTTP-сессии.

Для запуска через Docker из этой же папки используй `docker build -t ticketflow-spring-lab .` и `docker run --rm -p 127.0.0.1:18080:8080 ticketflow-spring-lab`. Dockerfile собирает проект и запускает тесты.

## Диагностика старта

Запусти JAR с аргументами `--spring.profiles.active=diagnosis --server.port=0 --debug`. Учебный профиль создаёт standardPrice и festivalPrice, а festivalDesk просит один PricePolicy. Найди имена кандидатов в конце журнала и отчёт условий выше. В DiagnosisConfig поставь `@Qualifier("festivalPrice")` на параметр метода festivalDesk (импорт из org.springframework.beans.factory.annotation). Собери заново, повтори запуск и сравни результат. Для обычной работы запусти без diagnosis.
