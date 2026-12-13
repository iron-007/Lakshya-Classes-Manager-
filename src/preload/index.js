import { contextBridge, ipcRenderer } from 'electron'

const api = {
  savePhoto: (data) => ipcRenderer.invoke('photos:save', data),
  readPhoto: (filePath) => ipcRenderer.invoke('photos:read', filePath),

  getStudents: () => ipcRenderer.invoke('students:getAll'),
  addStudent: (data) => ipcRenderer.invoke('students:add', data),
  updateStudent: (data) => ipcRenderer.invoke('students:update', data),
  lockStudent: (id) => ipcRenderer.invoke('students:lock', id),
  deleteStudent: (id) => ipcRenderer.invoke('students:delete', id),

  getTeachers: () => ipcRenderer.invoke('teachers:getAll'),
  addTeacher: (data) => ipcRenderer.invoke('teachers:add', data),
  updateTeacher: (data) => ipcRenderer.invoke('teachers:update', data),
  lockTeacher: (id) => ipcRenderer.invoke('teachers:lock', id),
  deleteTeacher: (id) => ipcRenderer.invoke('teachers:delete', id),

  getCourseFees: () => ipcRenderer.invoke('courseFees:getAll'),
  saveCourseFees: (items) => ipcRenderer.invoke('courseFees:saveAll', items),

  getActivities: (filter) => ipcRenderer.invoke('activities:getByFilter', filter),
  addActivity: (data) => ipcRenderer.invoke('activities:add', data),
  deleteActivity: (id) => ipcRenderer.invoke('activities:delete', id),
  deleteActivityRange: (filter) => ipcRenderer.invoke('activities:deleteRange', filter),

  getFeesStatus: (filter) => ipcRenderer.invoke('fees:getStatus', filter),
  getMonthlyFees: (filter) => ipcRenderer.invoke('fees:getMonthlyStatus', filter),
  getStudentMonthlyHistory: (filter) => ipcRenderer.invoke('fees:getStudentMonthlyHistory', filter),
  markFeePaid: (data) => ipcRenderer.invoke('fees:markPaid', data),

  getInstituteLogo: () => ipcRenderer.invoke('settings:getLogo'),
  saveInstituteLogo: (dataUrl) => ipcRenderer.invoke('settings:saveLogo', dataUrl),

  saveAdmissionFormPdf: (options) => ipcRenderer.invoke('pdf:saveAdmissionForm', options),
  backupDatabase: () => ipcRenderer.invoke('db:backup')
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('api', api)
} else {
  window.api = api
}