import { logger } from '../utils/logger';
import { Request, Response, NextFunction } from 'express';

/** What to say about a value MongoDB could not read, without its own error text. */
const castMessage = (err: any) => (err.kind === 'ObjectId' ? 'Invalid ID' : `Invalid value for ${err.path}`);

export const errorHandler = (
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  logger.error('APP', err);

  if (err.code === 11000) {
    const field = Object.keys(err.keyValue ?? {})[0] ?? 'value';
    res.status(409).json({ message: `A record with that ${field} already exists.` });
    return;
  }

  if (err.name === 'CastError') {
    res.status(400).json({ message: castMessage(err) });
    return;
  }

  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((val: any) => (val.name === 'CastError' ? castMessage(val) : val.message));
    res.status(400).json({ message: messages.join('. ') });
    return;
  }

  // Express marks errors that are safe to show, such as unreadable JSON, with
  // `expose`. Anything else may hold database or third-party details, and a
  // third party's status (Gemini's 401, say) must not reach the client either.
  if (err.expose === true) {
    res.status(err.status || 400).json({ message: err.message });
    return;
  }

  res.status(500).json({ message: 'Internal server error' });
};
