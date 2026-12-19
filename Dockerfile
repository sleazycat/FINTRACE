FROM node:22-alpine
WORKDIR /app
COPY --chown=node:node package.json server.mjs gemini.mjs ./
COPY --chown=node:node dist ./dist
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
