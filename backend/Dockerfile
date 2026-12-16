FROM eclipse-temurin:21-jre
WORKDIR /opt/workspace
COPY --chown=10001:10001 target/workspace-0.0.1-SNAPSHOT.jar app.jar
USER 10001:10001
EXPOSE 8443
ENTRYPOINT ["java","-XX:MaxRAMPercentage=70","-jar","app.jar","--spring.profiles.active=production"]
