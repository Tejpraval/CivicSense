import { request, isMockMode } from './apiClient.js';

const delay = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));

export const assistantService = {
  /**
   * Sends a message to the CivicOps Assistant.
   * @param {Object} payload - { message, conversationHistory, context }
   */
  async chat(payload) {
    if (isMockMode()) {
      await delay(250);
      return {
        success: true,
        reply: `Mock Assistant Response: Based on verified municipal records, your issue is being tracked actively by our municipal teams.`,
        verifiedFacts: [
          'Report REP-2026-0001: Pothole on Main Road (Status: IN_PROGRESS)',
          'Department: Roads & Infrastructure (Priority: HIGH)'
        ],
        recommendations: [
          'Check the citizen portal for real-time repair photo verification.'
        ],
        actionSuggestions: [
          { type: 'link', label: 'View Reports', url: '/reports' }
        ],
        userRole: 'citizen',
        timestamp: new Date().toISOString()
      };
    }
    return await request('/assistant/chat', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  /**
   * Retrieves quick starter prompts for the current user.
   */
  async getQuickPrompts() {
    if (isMockMode()) {
      await delay(100);
      return {
        success: true,
        data: {
          role: 'citizen',
          prompts: [
            'What is the current status of my reports?',
            'How does the repair verification process work?',
            'What should I do if a repaired issue returns or is incomplete?'
          ]
        }
      };
    }
    return await request('/assistant/quick-prompts', { method: 'GET' });
  }
};
