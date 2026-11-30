declare global {
  namespace Express {
    interface Request {
      /** Set by requireAuth for signed-in requests. */
      userId?: string;
    }
  }
}

export {};
