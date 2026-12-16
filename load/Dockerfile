FROM node:24.11.0-bookworm-slim
WORKDIR /app
COPY --chown=node:node run.mjs .
USER node
ENTRYPOINT ["node", "/app/run.mjs"]
