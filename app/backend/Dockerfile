FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000

# The app only runs node, so drop npm and the vulnerable packages bundled with it
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package*.json *.js ./
COPY --chown=node:node migrations ./migrations
USER node
EXPOSE 3000
CMD ["node","server.js"]
