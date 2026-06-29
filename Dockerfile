FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY server.js quorum.html ./
ENV PORT=8080 HOST=0.0.0.0 DATA_FILE=/app/data/rooms.json
EXPOSE 8080
VOLUME ["/app/data"]
CMD ["node", "server.js"]
