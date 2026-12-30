FROM mcr.microsoft.com/playwright:v1.56.1-noble
WORKDIR /app
RUN npm install --omit=dev --ignore-scripts playwright@1.56.1
COPY server.cjs ./
USER pwuser
CMD ["node","server.cjs"]
