import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const AGE_GROUPS = {
  child: [0, 17],
  adult: [18, 64],
  senior: [65, 125],
};
const APPOINTMENT_DURATION_MINUTES = 30;

export class HospitalStore {
  constructor(filePath, initialData = null) {
    this.filePath = filePath;
    this.memoryData = initialData ? structuredClone(initialData) : null;
    if (filePath) {
      mkdirSync(dirname(filePath), { recursive: true });
      this.read();
    } else if (!this.memoryData) {
      throw new Error("Provide either a data file path or initial in-memory data.");
    }
  }

  read() {
    if (this.memoryData) return structuredClone(this.memoryData);
    const data = JSON.parse(readFileSync(this.filePath, "utf8"));
    if (!Array.isArray(data.patients) || !Array.isArray(data.doctors) || !Array.isArray(data.appointments)) {
      throw new Error("Hospital data must contain patients, doctors, and appointments arrays.");
    }
    return data;
  }

  write(data) {
    if (this.memoryData) {
      this.memoryData = structuredClone(data);
      return;
    }
    const temporaryPath = `${this.filePath}.${process.pid}.${randomUUID()}.tmp`;
    writeFileSync(temporaryPath, `${JSON.stringify(data, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
    renameSync(temporaryPath, this.filePath);
  }

  searchPatients({ query = "", minAge, maxAge, ageGroup, department } = {}) {
    if (minAge !== undefined && maxAge !== undefined && minAge > maxAge) {
      throw new Error("min_age must be less than or equal to max_age.");
    }
    const data = this.read();
    const normalizedQuery = query.trim().toLowerCase();
    let lowerAge = minAge ?? 0;
    let upperAge = maxAge ?? 125;
    if (ageGroup) {
      const [groupMin, groupMax] = AGE_GROUPS[ageGroup];
      lowerAge = Math.max(lowerAge, groupMin);
      upperAge = Math.min(upperAge, groupMax);
    }
    return data.patients
      .filter((patient) => {
        const searchable = [patient.id, patient.name, patient.department].join(" ").toLowerCase();
        return searchable.includes(normalizedQuery)
          && patient.age >= lowerAge
          && patient.age <= upperAge
          && (!department || patient.department.toLowerCase() === department.toLowerCase());
      })
      .slice(0, 50)
      .map(({ id, name, age, department: patientDepartment }) => ({
        id,
        name,
        age,
        department: patientDepartment,
      }));
  }

  searchDoctors({ query = "", department } = {}) {
    const data = this.read();
    const normalizedQuery = query.trim().toLowerCase();
    return data.doctors
      .filter((doctor) => {
        const searchable = [doctor.id, doctor.name, doctor.specialty, doctor.department].join(" ").toLowerCase();
        return searchable.includes(normalizedQuery)
          && (!department || doctor.department.toLowerCase() === department.toLowerCase());
      })
      .slice(0, 50)
      .map(({ id, name, specialty, department: doctorDepartment, experience }) => ({
        id,
        name,
        specialty,
        department: doctorDepartment,
        experience,
      }));
  }

  searchAppointments({ patientId, doctorId, date }) {
    const data = this.read();
    const appointments = data.appointments
      .filter((appointment) => (!patientId || appointment.patient_id === patientId)
        && (!doctorId || appointment.doctor_id === doctorId)
        && (!date || appointment.appointment_datetime.startsWith(date)))
      .sort((left, right) => left.appointment_datetime.localeCompare(right.appointment_datetime));
    return appointments.map((appointment) => {
      const patient = data.patients.find((record) => record.id === appointment.patient_id);
      const doctor = data.doctors.find((record) => record.id === appointment.doctor_id);
      return {
        id: appointment.id,
        patient_id: appointment.patient_id,
        patient_name: patient?.name ?? "Unknown patient",
        doctor_id: appointment.doctor_id,
        doctor_name: doctor?.name ?? "Unknown doctor",
        appointment_datetime: appointment.appointment_datetime,
        duration_minutes: appointment.duration_minutes,
        status: appointment.status,
      };
    });
  }

  bookAppointment({ patientId, doctorId, appointmentDatetime }) {
    const startTime = parseFutureDatetime(appointmentDatetime);
    const data = this.read();
    const patient = data.patients.find((record) => record.id === patientId);
    if (!patient) throw new Error(`No patient found with id ${patientId}.`);
    const doctor = data.doctors.find((record) => record.id === doctorId);
    if (!doctor) throw new Error(`No doctor found with id ${doctorId}.`);

    const endTime = startTime + APPOINTMENT_DURATION_MINUTES * 60_000;
    const conflict = data.appointments.find((appointment) => {
      if (appointment.doctor_id !== doctorId || appointment.status !== "Booked") return false;
      const existingStart = Date.parse(appointment.appointment_datetime);
      const existingEnd = existingStart + appointment.duration_minutes * 60_000;
      return startTime < existingEnd && endTime > existingStart;
    });
    if (conflict) throw new Error(`Doctor ${doctorId} already has an appointment during that 30-minute slot.`);

    const nextNumber = data.appointments.reduce((highest, appointment) => {
      const number = Number(appointment.id.replace(/^AP-/, ""));
      return Number.isInteger(number) ? Math.max(highest, number) : highest;
    }, 0) + 1;
    const appointment = {
      id: `AP-${String(nextNumber).padStart(4, "0")}`,
      patient_id: patientId,
      doctor_id: doctorId,
      appointment_datetime: new Date(startTime).toISOString(),
      duration_minutes: APPOINTMENT_DURATION_MINUTES,
      status: "Booked",
    };
    data.appointments.push(appointment);
    this.write(data);
    return {
      ...appointment,
      patient_name: patient.name,
      doctor_name: doctor.name,
    };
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
