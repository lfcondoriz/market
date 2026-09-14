FROM node:20-alpine

WORKDIR /app

# Copy package manifests first for optimal caching
COPY package*.json ./

# Clean installation of dependencies
RUN npm ci

# Copy application source files
COPY . .

EXPOSE 5173

CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
