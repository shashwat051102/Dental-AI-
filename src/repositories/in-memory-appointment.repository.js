import { randomUUID } from "node:crypto";

export class InMemoryAppointmentRepository {
  constructor() {
    this.appointments = new Map();
    this.idempotencyIndex = new Map();
  }

  async findByIdempotencyKey(idempotencyKey) {
    if (!idempotencyKey) {
      return null;
    }

    const appointmentId = this.idempotencyIndex.get(idempotencyKey);
    return appointmentId ? this.appointments.get(appointmentId) : null;
  }

  async create({ service, requestedDate, userId, idempotencyKey }) {
    const existing = await this.findByIdempotencyKey(idempotencyKey);
    if (existing) {
      return existing;
    }

    const appointment = Object.freeze({
      id: randomUUID(),
      service,
      requestedDate,
      userId: userId || null,
      status: "REQUESTED",
      createdAt: new Date().toISOString(),
    });

    this.appointments.set(appointment.id, appointment);

    if (idempotencyKey) {
      this.idempotencyIndex.set(idempotencyKey, appointment.id);
    }

    return appointment;
  }
}
