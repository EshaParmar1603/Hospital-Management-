const STORAGE_KEY = "city-hospital-demo-v1";
const departments = ["Cardiology", "Neurology", "Pediatrics", "Orthopedics", "General Medicine", "Dermatology", "Oncology", "Emergency"];

const starterData = {
  patients: [
    { id: "CH-1042", name: "Olivia Bennett", age: 34, gender: "Female", department: "Cardiology", type: "Outpatient", phone: "(555) 010-2841", status: "Active" },
    { id: "CH-1041", name: "Ethan Brooks", age: 52, gender: "Male", department: "Orthopedics", type: "Inpatient", phone: "(555) 010-3926", status: "Active" },
    { id: "CH-1040", name: "Sophia Chen", age: 27, gender: "Female", department: "Pediatrics", type: "Outpatient", phone: "(555) 010-5174", status: "Follow-up" },
    { id: "CH-1039", name: "Noah Williams", age: 46, gender: "Male", department: "Neurology", type: "Inpatient", phone: "(555) 010-6193", status: "Active" },
    { id: "CH-1038", name: "Ava Patel", age: 61, gender: "Female", department: "General Medicine", type: "Outpatient", phone: "(555) 010-7215", status: "Discharged" },
    { id: "CH-1037", name: "Liam Johnson", age: 39, gender: "Male", department: "Cardiology", type: "Outpatient", phone: "(555) 010-8342", status: "Active" },
  ],
  doctors: [
    { id: "DR-201", name: "Dr. Maya Reynolds", specialty: "Cardiologist", department: "Cardiology", experience: "12 years", email: "maya.reynolds@cityhospital.example", phone: "(555) 020-1874" },
    { id: "DR-202", name: "Dr. James Carter", specialty: "Neurologist", department: "Neurology", experience: "9 years", email: "james.carter@cityhospital.example", phone: "(555) 020-2651" },
    { id: "DR-203", name: "Dr. Priya Shah", specialty: "Pediatrician", department: "Pediatrics", experience: "15 years", email: "priya.shah@cityhospital.example", phone: "(555) 020-3827" },
    { id: "DR-204", name: "Dr. Daniel Kim", specialty: "Orthopedic surgeon", department: "Orthopedics", experience: "11 years", email: "daniel.kim@cityhospital.example", phone: "(555) 020-4493" },
  ],
};

let data = loadData();
let activeView = "dashboard";
let editingRecord = null;
let toastTimer;

const byId = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));
const initials = (name) => String(name || "").replace(/^Dr\.\s*/i, "").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("");
const avatarClass = (index) => `color-${index % 5}`;

function loadData() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return structuredClone(starterData);
    const parsed = JSON.parse(saved);
    if (!parsed || !Array.isArray(parsed.patients) || !Array.isArray(parsed.doctors)) throw new Error("Saved hospital records have an invalid format.");
    return parsed;
  } catch (error) {
    console.error("Could not load City Hospital records:", error);
    return structuredClone(starterData);
  }
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch (error) {
    console.error("Could not save City Hospital records:", error);
    showToast("Could not save changes in this browser. Check storage settings.");
    return false;
  }
}

function showToast(message) {
  const toast = byId("toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2800);
}

function statusClass(status) {
  return `status-${String(status).toLowerCase().replace(/\s+/g, "-")}`;
}

function patientMarkup(patient, index, actions = false) {
  return `<tr>
    <td><div class="patient-person"><div class="patient-avatar ${avatarClass(index)}">${escapeHtml(initials(patient.name))}</div><div><strong>${escapeHtml(patient.name)}</strong><small>${escapeHtml(patient.phone)}</small></div></div></td>
    <td>${escapeHtml(patient.id)}</td>
    ${actions ? `<td>${escapeHtml(patient.age)} / ${escapeHtml(patient.gender)}</td>` : ""}
    <td>${escapeHtml(patient.department)}</td>
    <td><span class="type-pill type-${String(patient.type).toLowerCase()}">${escapeHtml(patient.type)}</span></td>
    ${actions ? `<td>${escapeHtml(patient.phone)}</td>` : ""}
    ${actions ? `<td><div class="row-actions"><button class="small-action" data-edit="patient" data-id="${escapeHtml(patient.id)}" aria-label="Edit ${escapeHtml(patient.name)}">✎</button><button class="small-action delete" data-delete="patient" data-id="${escapeHtml(patient.id)}" aria-label="Delete ${escapeHtml(patient.name)}">×</button></div></td>` : `<td><span class="status-pill ${statusClass(patient.status)}">${escapeHtml(patient.status)}</span></td>`}
  </tr>`;
}

function doctorPreviewMarkup(doctor, index) {
  return `<div class="team-member">
    <div class="doctor-avatar ${avatarClass(index)}">${escapeHtml(initials(doctor.name))}</div>
    <div class="team-member-info"><strong>${escapeHtml(doctor.name)}</strong><small>${escapeHtml(doctor.specialty)} · ${escapeHtml(doctor.department)}</small></div>
    <span class="availability">Available</span>
  </div>`;
}

function renderDashboard() {
  byId("totalPatients").textContent = data.patients.length;
  byId("totalDoctors").textContent = data.doctors.length;
  byId("inpatientCount").textContent = data.patients.filter((patient) => patient.type === "Inpatient").length;
  byId("outpatientCount").textContent = data.patients.filter((patient) => patient.type === "Outpatient").length;
  byId("patientNavCount").textContent = data.patients.length;
  byId("recentPatients").innerHTML = data.patients.slice(0, 5).map((patient, index) => patientMarkup(patient, index)).join("");
  byId("recentEmpty").classList.toggle("hidden", data.patients.length > 0);
  byId("teamPreview").innerHTML = data.doctors.slice(0, 4).map(doctorPreviewMarkup).join("");
  byId("teamEmpty").classList.toggle("hidden", data.doctors.length > 0);
}

function renderPatients() {
  const query = byId("patientSearch").value.trim().toLowerCase();
  const type = byId("patientTypeFilter").value;
  const filtered = data.patients.filter((patient) => {
    const text = [patient.name, patient.id, patient.department, patient.phone, patient.gender].join(" ").toLowerCase();
    return text.includes(query) && (!type || patient.type === type);
  });
  byId("patientResultCount").textContent = filtered.length;
  byId("patientsTable").innerHTML = filtered.map((patient) => patientMarkup(patient, data.patients.indexOf(patient), true)).join("");
  const empty = byId("patientsEmpty");
  empty.textContent = data.patients.length ? "No patients match your search." : "No patient records yet. Add your first patient.";
  empty.classList.toggle("hidden", filtered.length > 0);
}

function renderDoctors() {
  const query = byId("doctorSearch").value.trim().toLowerCase();
  const department = byId("doctorDepartmentFilter").value;
  const filtered = data.doctors.filter((doctor) => [doctor.name, doctor.specialty, doctor.department, doctor.id].join(" ").toLowerCase().includes(query) && (!department || doctor.department === department));
  byId("doctorResultCount").textContent = filtered.length;
  byId("doctorsGrid").innerHTML = filtered.map((doctor) => {
    const index = data.doctors.indexOf(doctor);
    return `<article class="doctor-card">
      <div class="doctor-card-top"><div class="doctor-avatar ${avatarClass(index)}">${escapeHtml(initials(doctor.name))}</div><div><h3>${escapeHtml(doctor.name)}</h3><div class="specialty">${escapeHtml(doctor.specialty)}</div></div></div>
      <div class="doctor-meta">
        <div class="doctor-meta-row"><span>Department</span><strong>${escapeHtml(doctor.department)}</strong></div>
        <div class="doctor-meta-row"><span>Experience</span><strong>${escapeHtml(doctor.experience)}</strong></div>
        <div class="doctor-meta-row"><span>Contact</span><strong>${escapeHtml(doctor.phone)}</strong></div>
      </div>
      <div class="doctor-card-actions"><button class="small-action" data-edit="doctor" data-id="${escapeHtml(doctor.id)}" aria-label="Edit ${escapeHtml(doctor.name)}">✎</button><button class="small-action delete" data-delete="doctor" data-id="${escapeHtml(doctor.id)}" aria-label="Delete ${escapeHtml(doctor.name)}">×</button></div>
    </article>`;
  }).join("");
  const empty = byId("doctorsEmpty");
  empty.textContent = data.doctors.length ? "No doctors match your search." : "No doctors in the directory yet. Add your first doctor.";
  empty.classList.toggle("hidden", filtered.length > 0);
}

function render() {
  renderDashboard();
  renderPatients();
  renderDoctors();
}

function navigate(view) {
  activeView = view;
  document.querySelectorAll(".view").forEach((section) => section.classList.toggle("active", section.id === `${view}View`));
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.view === view));
  const labels = { dashboard: "Overview", patients: "Patients", doctors: "Doctors" };
  byId("breadcrumbCurrent").textContent = labels[view];
  byId("sidebar").classList.remove("open");
}

function selectField(name, label, options, value, required = true) {
  return `<div class="field"><label for="${name}">${label}${required ? " *" : ""}</label><select id="${name}" name="${name}" ${required ? "required" : ""}><option value="">Select ${label.toLowerCase()}</option>${options.map((option) => `<option value="${escapeHtml(option)}" ${value === option ? "selected" : ""}>${escapeHtml(option)}</option>`).join("")}</select></div>`;
}

function inputField(name, label, type, value, options = {}) {
  const { required = true, placeholder = "", min, max } = options;
  return `<div class="field ${options.full ? "full-width" : ""}"><label for="${name}">${label}${required ? " *" : ""}</label><input id="${name}" name="${name}" type="${type}" value="${escapeHtml(value || "")}" ${required ? "required" : ""} ${placeholder ? `placeholder="${escapeHtml(placeholder)}"` : ""} ${min !== undefined ? `min="${min}"` : ""} ${max !== undefined ? `max="${max}"` : ""} /></div>`;
}

function openForm(kind, record = null) {
  editingRecord = record ? { kind, id: record.id } : null;
  const isPatient = kind === "patient";
  byId("modalTitle").textContent = `${record ? "Edit" : "Add"} ${kind}`;
  byId("modalDescription").textContent = record ? "Update the details for this record." : `Enter the details below to ${isPatient ? "create a patient record" : "add a doctor to the directory"}.`;
  byId("saveRecord").textContent = record ? "Save changes" : "Save record";
  byId("formError").classList.add("hidden");
  if (isPatient) {
    byId("formFields").innerHTML = [
      inputField("name", "Full name", "text", record?.name, { placeholder: "e.g. Taylor Smith", full: true }),
      inputField("age", "Age", "number", record?.age, { min: 0, max: 125 }),
      selectField("gender", "Gender", ["Female", "Male", "Non-binary", "Prefer not to say"], record?.gender),
      selectField("department", "Department", departments, record?.department),
      selectField("type", "Patient type", ["Inpatient", "Outpatient"], record?.type),
      inputField("phone", "Phone number", "tel", record?.phone, { placeholder: "(555) 010-0000" }),
      selectField("status", "Status", ["Active", "Follow-up", "Discharged"], record?.status),
    ].join("");
  } else {
    byId("formFields").innerHTML = [
      inputField("name", "Full name", "text", record?.name, { placeholder: "e.g. Dr. Taylor Smith", full: true }),
      inputField("specialty", "Specialty", "text", record?.specialty, { placeholder: "e.g. Cardiologist" }),
      selectField("department", "Department", departments, record?.department),
      inputField("experience", "Experience", "text", record?.experience, { placeholder: "e.g. 8 years" }),
      inputField("phone", "Phone number", "tel", record?.phone, { placeholder: "(555) 010-0000" }),
      inputField("email", "Email address", "email", record?.email, { full: true }),
    ].join("");
  }
  byId("modalBackdrop").classList.remove("hidden");
  document.body.style.overflow = "hidden";
  byId("formFields").querySelector("input, select")?.focus();
}

function closeForm() {
  byId("modalBackdrop").classList.add("hidden");
  document.body.style.overflow = "";
  byId("recordForm").reset();
  editingRecord = null;
}

function submitForm(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const values = Object.fromEntries(form.entries());
  const kind = (editingRecord && editingRecord.kind) || (byId("modalTitle").textContent.toLowerCase().includes("patient") ? "patient" : "doctor");
  const collection = kind === "patient" ? data.patients : data.doctors;
  const previousRecords = collection.slice();
  if (kind === "patient") values.age = Number(values.age);
  if (!values.name.trim()) return showFormError("Please enter a name.");
  if (editingRecord) {
    const index = collection.findIndex((record) => record.id === editingRecord.id);
    if (index < 0) return showFormError("This record could not be found. Close the form and try again.");
    collection[index] = { ...collection[index], ...values };
  } else {
    const prefix = kind === "patient" ? "CH" : "DR";
    const nextNumber = collection.reduce((highest, record) => Math.max(highest, Number(record.id.split("-")[1]) || 0), kind === "patient" ? 1000 : 200) + 1;
    collection.unshift({ id: `${prefix}-${nextNumber}`, ...values });
  }
  if (!saveData()) {
    if (kind === "patient") data.patients = previousRecords;
    else data.doctors = previousRecords;
    return;
  }
  const wasEditing = Boolean(editingRecord);
  closeForm();
  render();
  showToast(`${kind === "patient" ? "Patient" : "Doctor"} record ${wasEditing ? "updated" : "saved"}.`);
}

function showFormError(message) {
  byId("formError").textContent = message;
  byId("formError").classList.remove("hidden");
}

function deleteRecord(kind, id) {
  const collection = kind === "patient" ? data.patients : data.doctors;
  const record = collection.find((item) => item.id === id);
  if (!record || !window.confirm(`Delete ${record.name}'s ${kind} record? This cannot be undone.`)) return;
  const original = collection.slice();
  if (kind === "patient") data.patients = collection.filter((item) => item.id !== id);
  else data.doctors = collection.filter((item) => item.id !== id);
  if (!saveData()) {
    if (kind === "patient") data.patients = original;
    else data.doctors = original;
    return;
  }
  render();
  showToast(`${kind === "patient" ? "Patient" : "Doctor"} record deleted.`);
}

document.addEventListener("click", (event) => {
  const viewButton = event.target.closest("[data-view]");
  if (viewButton) return navigate(viewButton.dataset.view);
  const addButton = event.target.closest("[data-action]");
  if (addButton) return openForm(addButton.dataset.action === "add-patient" ? "patient" : "doctor");
  const editButton = event.target.closest("[data-edit]");
  if (editButton) {
    const collection = editButton.dataset.edit === "patient" ? data.patients : data.doctors;
    const record = collection.find((item) => item.id === editButton.dataset.id);
    if (record) openForm(editButton.dataset.edit, record);
    return;
  }
  const deleteButton = event.target.closest("[data-delete]");
  if (deleteButton) deleteRecord(deleteButton.dataset.delete, deleteButton.dataset.id);
});

document.querySelectorAll(".nav-item").forEach((item) => item.addEventListener("click", () => navigate(item.dataset.view)));
byId("patientSearch").addEventListener("input", renderPatients);
byId("patientTypeFilter").addEventListener("change", renderPatients);
byId("doctorSearch").addEventListener("input", renderDoctors);
byId("doctorDepartmentFilter").addEventListener("change", renderDoctors);
byId("recordForm").addEventListener("submit", submitForm);
byId("modalClose").addEventListener("click", closeForm);
byId("cancelModal").addEventListener("click", closeForm);
byId("modalBackdrop").addEventListener("click", (event) => {
  if (event.target === byId("modalBackdrop")) closeForm();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !byId("modalBackdrop").classList.contains("hidden")) closeForm();
});
byId("mobileMenu").addEventListener("click", () => byId("sidebar").classList.toggle("open"));
byId("todayLabel").textContent = new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric", year: "numeric" }).format(new Date());
byId("doctorDepartmentFilter").innerHTML += departments.map((department) => `<option value="${escapeHtml(department)}">${escapeHtml(department)}</option>`).join("");
render();
