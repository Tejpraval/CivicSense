const assistantService = require('../services/assistantService');

/**
 * POST /api/assistant/chat
 * Handles conversational queries with grounded facts and recommendations.
 */
const chat = async (req, res, next) => {
  try {
    const result = await assistantService.handleAssistantChat(req.body, req.user);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/assistant/quick-prompts
 * Returns role-appropriate starter prompts.
 */
const getPrompts = async (req, res, next) => {
  try {
    const prompts = assistantService.getQuickPrompts(req.user.role);
    res.status(200).json({
      success: true,
      data: {
        role: req.user.role,
        prompts
      }
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  chat,
  getPrompts
};
