FROM grafana/k6:1.8.3 AS k6
FROM eclipse-temurin:21-jdk-noble AS build
ADD --checksum=sha256:4b7195b6a4f5c81af4c0212677a32ee8143643401bc6e1e8412e6b06ea82beac https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.9.11/apache-maven-3.9.11-bin.tar.gz /tmp/maven.tgz
RUN tar -xzf /tmp/maven.tgz -C /opt
ENV PATH="/opt/apache-maven-3.9.11/bin:$PATH"
WORKDIR /src
COPY pom.xml .
RUN --mount=type=cache,target=/root/.m2,sharing=locked mvn -itr -B -ntp org.apache.maven.plugins:maven-dependency-plugin:3.8.1:copy-dependencies -DoutputDirectory=/src/lib
COPY src src
COPY ui src/main/resources/ui
RUN --mount=type=cache,target=/root/.m2,sharing=locked mvn -itr -B -ntp package
FROM eclipse-temurin:21-jdk-noble
WORKDIR /app
COPY --from=k6 /usr/bin/k6 /usr/local/bin/k6
COPY k6 k6
COPY --from=build /src/lib/ lib/
COPY --from=build /src/target/load-lab-1.0.jar /app/load.jar
USER 10001:10001
ENTRYPOINT ["java","-XX:ActiveProcessorCount=2","-Xmx160m","-cp","load.jar:lib/*","lab.Workshop"]
