import { randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import seedData from "./data/mcp-demo-seed.json" with { type: "json" };

const AGE_GROUPS = {
  child: [0, 17],
  adult: [18, 64],
  senior: [65, 125],
};

export class PostgresHospitalStore {
  constructor(connectionString) {
    this.sql = neon(connectionString);
    this.initialization = null;
  }

  initialize() {
    if (!this.initialization) {
      this.initialization = this.createSchemaAndSeed().catch((error) => {
        this.initialization = null;
        throw error;
      });
    }
    return this.initialization;
  }

  async createSchemaAndSeed() {
    await this.sql`CREATE EXTENSION IF NOT EXISTS btree_gist`;
    await this.sql`
      CREATE TABLE IF NOT EXISTS mcp_patients (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        age INTEGER NOT NULL CHECK (age BETWEEN 0 AND 125),
        department TEXT NOT NULL
      )
    `;
    await this.sql`
      CREATE TABLE IF NOT EXISTS mcp_doctors (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        specialty TEXT NOT NULL,
        department TEXT NOT NULL,
        experience TEXT NOT NULL
      )
    `;
    await this.sql`
      CREATE TABLE IF NOT EXISTS mcp_appointments (
        id TEXT PRIMARY KEY,
        patient_id TEXT NOT NULL REFERENCES mcp_patients(id),
        doctor_id TEXT NOT NULL REFERENCES mcp_doctors(id),
        appointment_datetime TIMESTAMPTZ NOT NULL,
        duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes = 30),
        status TEXT NOT NULL DEFAULT 'Booked',
        CONSTRAINT mcp_doctor_appointments_no_overlap
          EXCLUDE USING gist (
            doctor_id WITH =,
            tstzrange(appointment_datetime, appointment_datetime + INTERVAL '30 minutes', '[)') WITH &&
          ) WHERE (status = 'Booked')
      )
    `;

    await this.sql.transaction([
      ...seedData.patients.map((patient) => this.sql`
        INSERT INTO mcp_patients (id, name, age, department)
        VALUES (${patient.id}, ${patient.name}, ${patient.age}, ${patient.department})
        ON CONFLICT (id) DO NOTHING
      `),
      ...seedData.doctors.map((doctor) => this.sql`
        INSERT INTO mcp_doctors (id, name, specialty, department, experience)
        VALUES (${doctor.id}, ${doctor.name}, ${doctor.specialty}, ${doctor.department}, ${doctor.experience})
        ON CONFLICT (id) DO NOTHING
      `),
    ]);
  }

  async searchPatients({ query = "", minAge, maxAge, ageGroup, department } = {}) {
    if (minAge !== undefined && maxAge !== undefined && minAge > maxAge) {
      throw new Error("min_age must be less than or equal to max_age.");
    }
    let lowerAge = minAge ?? 0;
    let upperAge = maxAge ?? 125;
    if (ageGroup) {
      const [groupMin, groupMax] = AGE_GROUPS[ageGroup];
      lowerAge = Math.max(lowerAge, groupMin);
      upperAge = Math.min(upperAge, groupMax);
    }

    const rows = await this.sql`
      SELECT id, name, age, department
      FROM mcp_patients
      WHERE strpos(lower(concat_ws(' ', id, name, department)), lower(${query.trim()})) > 0
        AND age BETWEEN ${lowerAge} AND ${upperAge}
        AND (${department ?? null}::text IS NULL OR lower(department) = lower(${department ?? null}))
      ORDER BY name
      LIMIT 50
    `;
    return rows;
  }

  async searchDoctors({ query = "", department } = {}) {
    const rows = await this.sql`
      SELECT id, name, specialty, department, experience
      FROM mcp_doctors
      WHERE strpos(lower(concat_ws(' ', id, name, specialty, department)), lower(${query.trim()})) > 0
        AND (${department ?? null}::text IS NULL OR lower(department) = lower(${department ?? null}))
      ORDER BY name
      LIMIT 50
    `;
    return rows;
  }

  async searchAppointments({ patientId, doctorId, date }) {
    const rows = await this.sql`
      SELECT a.id, a.patient_id, p.name AS patient_name,
             a.doctor_id, d.name AS doctor_name, a.appointment_datetime,
             a.duration_minutes, a.status
      FROM mcp_appointments a
      JOIN mcp_patients p ON p.id = a.patient_id
      JOIN mcp_doctors d ON d.id = a.doctor_id
      WHERE (${patientId ?? null}::text IS NULL OR a.patient_id = ${patientId ?? null})
        AND (${doctorId ?? null}::text IS NULL OR a.doctor_id = ${doctorId ?? null})
        AND (${date ?? null}::date IS NULL OR (
          a.appointment_datetime >= (${date ?? null}::date AT TIME ZONE 'UTC')
          AND a.appointment_datetime < ((${date ?? null}::date + INTERVAL '1 day') AT TIME ZONE 'UTC')
        ))
      ORDER BY a.appointment_datetime
      LIMIT 100
    `;
    return rows.map((appointment) => ({
      ...appointment,
      appointment_datetime: new Date(appointment.appointment_datetime).toISOString(),
    }));
  }

  async bookAppointment({ patientId, doctorId, appointmentDatetime }) {
    const startTime = parseFutureDatetime(appointmentDatetime);
    const [patients, doctors] = await Promise.all([
      this.sql`SELECT id, name FROM mcp_patients WHERE id = ${patientId}`,
      this.sql`SELECT id, name FROM mcp_doctors WHERE id = ${doctorId}`,
    ]);
    const patient = patients[0];
    if (!patient) throw new Error(`No patient found with id ${patientId}.`);
    const doctor = doctors[0];
    if (!doctor) throw new Error(`No doctor found with id ${doctorId}.`);

    try {
      const appointmentId = `AP-${randomUUID()}`;
      const rows = await this.sql`
        INSERT INTO mcp_appointments (id, patient_id, doctor_id, appointment_datetime)
        VALUES (${appointmentId}, ${patientId}, ${doctorId}, ${new Date(startTime).toISOString()})
        RETURNING id, patient_id, doctor_id, appointment_datetime, duration_minutes, status
      `;
      return {
        ...rows[0],
        patient_name: patient.name,
        doctor_name: doctor.name,
        appointment_datetime: new Date(rows[0].appointment_datetime).toISOString(),
      };
    } catch (error) {
      if (error.code === "23P01") {
        throw new Error(`Doctor ${doctorId} already has an appointment during that 30-minute slot.`);
      }
      throw error;
    }
  }
}

function parseFutureDatetime(value) {
  const isoWithTimezone = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
  const match = value.match(isoWithTimezone);
  const timestamp = Date.parse(value);
  const dateTimestamp = match ? Date.parse(`${match[1]}T00:00:00Z`) : NaN;
  if (!match || !Number.isFinite(timestamp) || !Number.isFinite(dateTimestamp)
    || new Date(dateTimestamp).toISOString().slice(0, 10) !== match[1]) {
    throw new Error("appointment_datetime must be a valid ISO 8601 date/time with an explicit timezone offset.");
  }
  if (timestamp <= Date.now()) throw new Error("Appointments must be booked for a future date and time.");
  return timestamp;
}
