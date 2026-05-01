// Augment the Express Request type to include rawBody
declare namespace Express {
    interface Request {
        rawBody?: Buffer;
    }
}
