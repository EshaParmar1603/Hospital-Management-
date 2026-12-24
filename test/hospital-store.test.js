import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { HospitalStore } from "../hospital-store.js";

const temporaryDirectories = [];

function createStore() {
  const directory = mkdtempSync(join(tmpdir(), "city-hospital-mcp-"));
  temporaryDirectories.push(directory);
  const filePath = join(directory, "hospital.json");
  writeFileSync(filePath, JSON.stringify({
    patients: [{ id: "P-1", name: "Alex Demo", age: 34, department: "Cardiology" }],
    doctors: [{ id: "D-1", name: "Dr. Demo", specialty: "Cardiology", department: "Cardiology" }],
    appointments: [],
  }));
  return new HospitalStore(filePath);
}

afterEach(() => {
  while (temporaryDirectories.length) rmSync(temporaryDirectories.pop(), { recursive: true, force: true });
});

test("patient search combines query, age group, and explicit age bounds", () => {
  const store = createStore();
  assert.deepEqual(store.searchPatients({ query: "alex", ageGroup: "adult", minAge: 30 }), [{
    id: "P-1",
    name: "Alex Demo",
    age: 34,
    department: "Cardiology",
  }]);
  assert.deepEqual(store.searchPatients({ ageGroup: "child" }), []);
  assert.throws(() => store.searchPatients({ minAge: 50, maxAge: 20 }), /min_age/);
});

test("doctor booking rejects overlapping times and persists successful appointments", () => {
  const store = createStore();
  const firstSlot = new Date(Date.now() + 60 * 60_000);
  firstSlot.setSeconds(0, 0);
  const appointmentDatetime = firstSlot.toISOString();

  const booked = store.bookAppointment({
    patientId: "P-1",
    doctorId: "D-1",
    appointmentDatetime,
  });
  assert.equal(booked.id, "AP-0001");
  assert.equal(store.searchAppointments({ doctorId: "D-1" }).length, 1);
  assert.throws(() => store.bookAppointment({
    patientId: "P-1",
    doctorId: "D-1",
    appointmentDatetime: new Date(firstSlot.getTime() + 10 * 60_000).toISOString(),
  }), /already has an appointment/);
});

test("booking requires existing records and a timezone-qualified future date", () => {
  const store = createStore();
  assert.throws(() => store.bookAppointment({
    patientId: "missing",
    doctorId: "D-1",
    appointmentDatetime: new Date(Date.now() + 60 * 60_000).toISOString(),
  }), /No patient found/);
  assert.throws(() => store.bookAppointment({
    patientId: "P-1",
    doctorId: "D-1",
    appointmentDatetime: "2030-01-01T10:00",
  }), /explicit timezone/);
  assert.throws(() => store.bookAppointment({
    patientId: "P-1",
    doctorId: "D-1",
    appointmentDatetime: "2030-02-31T10:00:00Z",
  }), /explicit timezone/);
});

test("in-memory store keeps bookings on its instance without mutating its seed data", () => {
  const seed = {
    patients: [{ id: "P-1", name: "Alex Demo", age: 34, department: "Cardiology" }],
    doctors: [{ id: "D-1", name: "Dr. Demo", specialty: "Cardiology", department: "Cardiology" }],
    appointments: [],
  };
  const store = new HospitalStore(null, seed);
  const appointmentTime = new Date(Date.now() + 60 * 60_000);
  appointmentTime.setSeconds(0, 0);

  store.bookAppointment({
    patientId: "P-1",
    doctorId: "D-1",
    appointmentDatetime: appointmentTime.toISOString(),
  });

  assert.equal(store.searchAppointments({ doctorId: "D-1" }).length, 1);
  assert.equal(new HospitalStore(null, seed).searchAppointments({ doctorId: "D-1" }).length, 0);
  assert.equal(seed.appointments.length, 0);
});
