import { Router } from 'express';
import { healthCheck } from '../controllers/healthController';
import userRouter from './api/users';

const router = Router();

// GET /api/health
router.get('/health', healthCheck);

// /api/users
router.use('/users', userRouter);

export default router;
