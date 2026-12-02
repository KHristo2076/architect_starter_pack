FROM eclipse-temurin:21-jdk-noble AS build
ADD --checksum=sha256:4b7195b6a4f5c81af4c0212677a32ee8143643401bc6e1e8412e6b06ea82beac https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.9.11/apache-maven-3.9.11-bin.tar.gz /tmp/maven.tgz
RUN tar -xzf /tmp/maven.tgz -C /opt
ENV PATH="/opt/apache-maven-3.9.11/bin:$PATH"
WORKDIR /src
COPY pom.xml .
COPY src src
RUN --mount=type=cache,target=/root/.m2,sharing=locked mvn -B -ntp package
FROM eclipse-temurin:21-jre-noble
WORKDIR /app
COPY --from=build /src/target/spring-lab-1.0.jar /app/lab.jar
USER 10001:10001
ENTRYPOINT ["java","-XX:MaxRAMPercentage=55","-jar","/app/lab.jar"]
