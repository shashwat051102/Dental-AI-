export class BookingService {
  constructor({ appointmentRepository, clinic }) {
    this.appointmentRepository = appointmentRepository;
    this.clinic = clinic;
  }

  async requestBooking({ service, date, userId, idempotencyKey }) {
    if (!service) {
      return {
        reply: `Which service would you like to book? We offer ${this.clinic.services.join(", ")}.`,
        appointment: null,
      };
    }

    if (!date) {
      return {
        reply: `What date would you prefer for your ${service} appointment?`,
        appointment: null,
      };
    }

    const scopedIdempotencyKey = idempotencyKey
      ? `${userId || "anonymous"}:${idempotencyKey}`
      : null;
    const storedAppointment = await this.appointmentRepository.create({
      service,
      requestedDate: date,
      userId,
      idempotencyKey: scopedIdempotencyKey,
    });
    const appointment = {
      id: storedAppointment.id,
      service: storedAppointment.service,
      requestedDate: storedAppointment.requestedDate,
      status: storedAppointment.status,
      createdAt: storedAppointment.createdAt,
    };

    return {
      reply: `Your ${service} appointment request for ${date} has been recorded.`,
      appointment,
    };
  }
}
