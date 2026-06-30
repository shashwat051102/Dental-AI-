export class ChatController {
  constructor(chatService) {
    this.chatService = chatService;
  }

  chat = async (req, res) => {
    const result = await this.chatService.respond({
      message: req.validatedBody.message,
      userId: req.get("x-user-id")?.trim() || null,
      idempotencyKey: req.get("idempotency-key")?.trim() || null,
    });

    res.status(200).json({
      ...result,
      requestId: req.requestId,
    });
  };
}
