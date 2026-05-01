import { Request, Response, NextFunction } from 'express';
import { createUserSchema } from '../validators/userValidator';

// In-memory store — replace with your DB layer
const users = [
    { id: '1', name: 'Alice', email: 'alice@example.com' },
    { id: '2', name: 'Bob', email: 'bob@example.com' },
];

export const getUsers = (_req: Request, res: Response): void => {
    res.json({ data: users });
};

export const getUserById = (req: Request, res: Response, next: NextFunction): void => {
    const user = users.find((u) => u.id === req.params.id);
    if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
    }
    res.json({ data: user });
};

export const createUser = (req: Request, res: Response, next: NextFunction): void => {
    const result = createUserSchema.safeParse(req.body);
    if (!result.success) {
        res.status(422).json({ error: result.error.flatten() });
        return;
    }

    const newUser = { id: String(users.length + 1), ...result.data };
    users.push(newUser);
    res.status(201).json({ data: newUser });
};
