FROM mcr.microsoft.com/playwright:v1.66.1-noble
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends pulseaudio ffmpeg && rm -rf /var/lib/apt/lists/*
RUN npm install --omit=dev --ignore-scripts playwright@1.66.1 sharp@0.34.5 ioredis@5.8.2 ws@8.23.4
COPY server.cjs ./
USER pwuser
CMD ["sh","-c","pulseaudio --start --exit-idle-time=-1 --load='module-null-sink sink_name=astra' || echo Audio_unavailable; exec node server.cjs"]
