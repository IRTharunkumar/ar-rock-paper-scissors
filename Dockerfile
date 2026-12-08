FROM eclipse-temurin:17-jdk-alpine AS build
WORKDIR /app
COPY backend/ backend/
COPY frontend/ frontend/
RUN mkdir -p build/classes/static dist \
    && javac --release 17 -encoding UTF-8 -d build/classes backend/src/main/java/com/arrps/*.java \
    && cp -r frontend/* build/classes/static/ \
    && jar --create --file dist/ar-rps-arena.jar --main-class=com.arrps.Application -C build/classes .

FROM eclipse-temurin:17-jre-alpine
WORKDIR /app
COPY --from=build /app/dist/ar-rps-arena.jar /app/ar-rps-arena.jar
EXPOSE 8080
ENV PORT=8080
CMD ["java", "-jar", "/app/ar-rps-arena.jar"]
