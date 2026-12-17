// Ordered receptionist dialogue steps used by the voice booking UI and progress bar.
// The backend remains the final authority for validating and saving appointments.
export const BOOKING_STEPS = [
  {id: "hospital", title: "Hospital", question: "Which verified hospital would you like to visit? Please share its name or city.", rule: "Select exactly one hospital returned by GET /hospitals."},
  {id: "doctor", title: "Doctor", question: "Which doctor would you like to consult at this hospital? You may say their name or specialization.", rule: "Select exactly one doctor returned for the chosen hospital."},
  {id: "date", title: "Date", question: "What date would be most convenient for your visit? You may say today, tomorrow, or any date within the next seven days.", rule: "Accept only a valid date within the booking window."},
  {id: "slot", title: "Time", question: "Which of these available appointment times works best for you?", rule: "Refresh live slots; accept only a currently available time."},
  {id: "age", title: "Patient age", question: "May I have the patient’s age in years, please?", rule: "Require an integer from 0 to 120."},
  {id: "reason", title: "Reason for visit", question: "Could you briefly share the reason for this visit?", rule: "Require 10 to 1000 characters."},
  {id: "temperature", title: "Temperature", question: "Do you happen to know the patient’s current temperature? You may share it in Celsius or Fahrenheit, or simply say skip.", rule: "Optional. If provided, validate 95 to 110 degrees Fahrenheit."},
  {id: "symptoms", title: "Symptoms", question: "Are there any symptoms you would like the doctor to note beforehand? Please list them, or say none.", rule: "Optional. Capture at most 12 symptoms."},
  {id: "confirm", title: "Review and confirm", question: "Please review these details and say yes to confirm your appointment, or no to cancel.", rule: "Never submit before an explicit yes."},
];

export const stepNumber = id => BOOKING_STEPS.findIndex(item => item.id === id) + 1;
export const stepDefinition = id => BOOKING_STEPS.find(item => item.id === id);
