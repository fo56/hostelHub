import { Request } from 'express';
import { rateLimit, ipKeyGenerator, MemoryStore } from 'express-rate-limit';

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

// One in-memory store per limiter. Fine for a single server process; switch to a
// shared store (e.g. rate-limit-mongo or Redis) if you run several instances.
const stores: MemoryStore[] = [];
const store = () => {
  const s = new MemoryStore();
  stores.push(s);
  return s;
};

/** Clears every counter. Used by tests so one test's attempts don't affect the next. */
export const resetRateLimits = async () => {
  await Promise.all(stores.map((s) => s.resetAll()));
};

const tooMany = (message: string) => ({ message });

const ipKey = (req: Request) => ipKeyGenerator(req.ip ?? '');

const usernameKey = (req: Request) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  // Requests without a username are rejected with 400 anyway; group them under the IP.
  return username ? `user:${username}` : `ip:${ipKey(req)}`;
};

// 5 failed logins per username per 15 minutes. Successful logins don't count,
// so a student who mistypes once and then gets it right is not penalised.
export const loginUsernameLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 5,
  keyGenerator: usernameKey,
  skipSuccessfulRequests: true,
  store: store(),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: tooMany('Too many failed login attempts for this account. Please try again in 15 minutes.'),
});

/** Lets a user sign in again right away after an admin resets their password. */
export const clearFailedLogins = (username: string) => loginUsernameLimiter.resetKey(`user:${username}`);

// 300 failed logins per IP per 15 minutes. A whole hostel can share one Wi-Fi IP,
// so successful logins don't count and the limit is loose; the per-username limit
// does the real work.
export const loginIpLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 300,
  keyGenerator: ipKey,
  skipSuccessfulRequests: true,
  store: store(),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: tooMany('Too many failed login attempts from this network. Please try again later.'),
});

// Every open page renews its session every 15 minutes, so only failed renewals count.
export const refreshIpLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 300,
  keyGenerator: ipKey,
  skipSuccessfulRequests: true,
  store: store(),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: tooMany('Too many requests. Please try again later.'),
});

// Creating a hostel is rare: 5 attempts per IP per hour.
export const registerIpLimiter = rateLimit({
  windowMs: ONE_HOUR,
  limit: 5,
  keyGenerator: ipKey,
  store: store(),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: tooMany('Too many registration attempts. Please try again later.'),
});
