type LogLevel = 'info' | 'warn' | 'error' | 'debug';

const logAt = (level: LogLevel) => (context: string, message: string, data?: any) => {
  const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] [${context}] ${message}`;
  if (data !== undefined) {
    console[level](line, data);
  } else {
    console[level](line);
  }
};

export const logger = {
  info: logAt('info'),
  warn: logAt('warn'),
  error: logAt('error'),
  debug: logAt('debug'),
};
