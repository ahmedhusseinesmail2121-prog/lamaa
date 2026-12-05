# syntax=docker/dockerfile:1
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY src/Lamma.Api/Lamma.Api.csproj src/Lamma.Api/
RUN dotnet restore src/Lamma.Api/Lamma.Api.csproj
COPY src/ src/
RUN dotnet publish src/Lamma.Api/Lamma.Api.csproj -c Release -o /app --no-restore /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
ENV ASPNETCORE_URLS=http://+:8080 \
    ASPNETCORE_ENVIRONMENT=Production \
    DOTNET_RUNNING_IN_CONTAINER=true
COPY --from=build /app .
# Uploaded images and generated push keys live on volumes.
RUN mkdir -p /app/wwwroot/media /app/App_Data && chown -R app:app /app/wwwroot /app/App_Data
USER app
EXPOSE 8080
ENTRYPOINT ["dotnet", "Lamma.Api.dll"]
