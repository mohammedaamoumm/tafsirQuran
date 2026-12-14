FROM node:22-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends libgomp1 ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --chown=node:node server.js database.js ./
COPY --chown=node:node data ./data
COPY --chown=node:node db ./db
COPY --chown=node:node public ./public

ENV NODE_ENV=production
EXPOSE 3000
USER node

CMD ["npm", "start"]
