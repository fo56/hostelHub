import toast from 'react-hot-toast';

/** Logs an error to the console and shows its message to the user as a toast. */
export function logError(context: string, message: string, data?: unknown) {
  const line = `[${new Date().toISOString()}] [ERROR] [${context}] ${message}`;
  if (data !== undefined) {
    console.error(line, data);
  } else {
    console.error(line);
  }
  toast.error(message);
}
