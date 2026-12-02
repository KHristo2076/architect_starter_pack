FROM eclipse-temurin:21-jdk-noble AS build
ADD --checksum=sha256:4b7195b6a4f5c81af4c0212677a32ee8143643401bc6e1e8412e6b06ea82beac https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.9.11/apache-maven-3.9.11-bin.tar.gz /tmp/maven.tgz
RUN tar -xzf /tmp/maven.tgz -C /opt
ENV PATH="/opt/apache-maven-3.9.11/bin:$PATH"
WORKDIR /src
COPY pom.xml .
COPY src src
RUN --mount=type=cache,target=/root/.m2,sharing=locked mvn -B -ntp package org.apache.maven.plugins:maven-dependency-plugin:3.8.1:copy-dependencies -DoutputDirectory=/src/lib
RUN jar xf lib/sqlite-jdbc-3.49.1.0.jar org/sqlite/native/Linux && cp "org/sqlite/native/Linux/$(uname -m)/libsqlitejdbc.so" /src/libsqlitejdbc.so
FROM eclipse-temurin:21-jre-noble
WORKDIR /app
COPY --from=build /src/libsqlitejdbc.so /app/native/libsqlitejdbc.so
COPY --from=build /src/lib/ lib/
COPY --from=build /src/target/kafka-lab-1.0.jar /app/kafka.jar
RUN mkdir -p /data && chown 10001:10001 /data
USER 10001:10001
ENTRYPOINT ["java","-Dorg.sqlite.lib.path=/app/native","-XX:ActiveProcessorCount=2","-XX:MaxRAMPercentage=50","-cp","kafka.jar:lib/*","lab.Workshop"]
