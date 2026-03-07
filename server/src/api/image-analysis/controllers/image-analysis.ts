import { Context } from "koa";
import { analyzeImage } from "../services/gemini";

export default {
  async analyze(ctx: Context) {
    try {
      const files: any = ctx.request.files;

      if (!files || !files.image) {
        ctx.throw(400, "No image uploaded");
      }

      const file = files.image;
      const filePath = file.filepath;

      const result = await analyzeImage(filePath);

      ctx.body = {
        success: true,
        result,
      };

    } catch (error: any) {
      console.error("AI ERROR:", error);
      ctx.throw(500, error.message);
    }
  },
};