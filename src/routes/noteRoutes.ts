import { Router } from 'express';
import { noteController } from '../controllers/noteController';

const router = Router();

router.post('/', noteController.create);
router.get('/', noteController.list);
router.get('/:id', noteController.getById);
router.put('/:id', noteController.update);
router.delete('/:id', noteController.delete);

export default router;  