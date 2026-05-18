import { Router, type IRouter } from "express";
import healthRouter from "./health";
import aiDraftRouter from "./ai-draft";

const router: IRouter = Router();

router.use(healthRouter);
router.use(aiDraftRouter);

export default router;
