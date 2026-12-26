import { Request, Response } from 'express';
import * as MenuRetrieve from '../services/menuRetrieve.service';
/**
 * GET CURRENT MESS MENU (latest published)
 */
export const getCurrentMessMenu = async (req: Request, res: Response) => {
    const hostelId = req.user!.hostelId

    const menu = await MenuRetrieve.getCurrentMenu(hostelId.toString())

    if (!menu) {
      return res.status(200).json(null)
    }

    return res.json({
      meals: menu.meals,
      generatedAt: menu.generatedAt
    })

}
