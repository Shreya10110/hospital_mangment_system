import {useEffect, useRef, useState} from "react";
import {Link} from "react-router-dom";
import {ArrowLeft, CalendarCheck, CheckCircle2, Headphones, Mic, MicOff, RotateCcw, Send, Sparkles, Volume2, VolumeX} from "lucide-react";
import {api} from "../api/client";
import {BOOKING_STEPS, stepDefinition, stepNumber} from "./booking_steps";
import {normalize, stripFillerWords, localIsoDate, parseSpokenDate, parseNumberWords, parseSpokenSlot, spokenDateLabel, getHospitalLabel, getDoctorLabel} from "./speech_parsers";
import {interpretAnswer} from "./ai_fallback_client";
import "./voice_agent.css";

const SYMPTOM_SKIP = /^(no|none|no symptoms|nothing|skip|not now)$/i;
const CANCEL_WORDS = /^(cancel|stop|quit|end|cancel booking)$/i;
const CONFIRM_YES = /^(yes|yeah|yep|sure|ok|okay|sounds good|confirm|confirm please|book it|go ahead|go for it|please do|submit|correct|that is right)$/i;
const CONFIRM_NO = /^(no|nope|no thanks|don't book|do not book|not now|incorrect)$/i;

export default function VoiceBookingAgentPage() {
  const [step, setStep] = useState("idle");
  const [messages, setMessages] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [slots, setSlots] = useState([]);
  const [answers, setAnswers] = useState({hospital: null, doctor: null, date: "", slot: "", age: "", reason: "", temperature: null, symptoms: []});
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [autoListen, setAutoListen] = useState(true);
  const [voiceError, setVoiceError] = useState("");
  const [bookedAppointment, setBookedAppointment] = useState(null);
  const [speechSupported, setSpeechSupported] = useState(false);

  const recognitionRef = useRef(null);
  const answerHandlerRef = useRef(null);
  const latestPromptRef = useRef("");
  const answerInProgressRef = useRef(false);
  const messagesEndRef = useRef(null);
  const autoListenStateRef = useRef({autoListen: true, voiceMuted: false, step: "idle", loading: false});

  useEffect(() => {
    autoListenStateRef.current = {autoListen, voiceMuted, step, loading};
  }, [autoListen, voiceMuted, step, loading]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({behavior: "smooth", block: "end"});
  }, [messages, loading, step]);

  const askModel = async (currentStep, utterance, options = []) => {
    setLoading(true);
    try { return await interpretAnswer(currentStep, utterance, options); }
    finally { setLoading(false); }
  };

  const stopSpeaking = () => {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  const startListening = () => {
    setVoiceError("");
    stopSpeaking();
    if (!recognitionRef.current) {
      setVoiceError("Voice recognition is unavailable in this browser. Please type your answer below to continue.");
      return;
    }
    try {
      recognitionRef.current.start();
      setListening(true);
    } catch {
      setListening(false);
      setVoiceError("The microphone is busy. Please wait a moment and tap again, or type your answer.");
    }
  };

  const stopListening = () => {
    try { recognitionRef.current?.stop(); } catch { /* no active session */ }
    setListening(false);
  };

  useEffect(() => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    setSpeechSupported(Boolean(Recognition));
    if (!Recognition) return undefined;

    const recognition = new Recognition();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = event => {
      const recognized = event.results?.[0]?.[0]?.transcript?.trim();
      setListening(false);
      if (recognized) {
        setDraft(recognized);
        answerHandlerRef.current?.(recognized);
      }
    };
    recognition.onerror = event => {
      setListening(false);
      if (event.error !== "no-speech" && event.error !== "aborted") {
        setVoiceError("I couldn’t access the microphone. Please type your answer below or try tapping Speak again.");
      }
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    return () => {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      try { recognition.abort(); } catch { /* no active recognition session */ }
      window.speechSynthesis?.cancel();
    };
  }, []);

  const say = (text, role = "assistant", {listenAfter = false} = {}) => {
    const safeText = String(text || "");
    if (!safeText) return;
    setMessages(current => [...current, {id: `${Date.now()}-${Math.random()}`, role, text: safeText}]);
    if (role === "assistant" && !voiceMuted && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(safeText);
      utterance.lang = "en-IN";
      utterance.rate = 0.98;
      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => {
        setIsSpeaking(false);
        const state = autoListenStateRef.current;
        if (listenAfter && state.autoListen && !state.voiceMuted && !state.loading && recognitionRef.current && !["idle", "done", "submitting"].includes(state.step)) {
          try {
            recognitionRef.current.start();
            setListening(true);
          } catch { /* ignore if mic is already active or browser blocks auto-start */ }
        }
      };
      utterance.onerror = () => setIsSpeaking(false);
      window.speechSynthesis.speak(utterance);
    }
  };

  const ask = (nextStep, text) => {
    setStep(nextStep);
    latestPromptRef.current = text;
    say(text, "assistant", {listenAfter: true});
  };

  const reset = (withMessage = false) => {
    try { recognitionRef.current?.abort(); } catch { /* no active session */ }
    stopSpeaking();
    setStep("idle");
    setMessages(withMessage ? [{id: `${Date.now()}-cancelled`, role: "assistant", text: "Certainly—I have cancelled this booking request, and no appointment was created. Whenever you are ready, I will be glad to help you start again."}] : []);
    setHospitals([]);
    setDoctors([]);
    setSlots([]);
    setAnswers({hospital: null, doctor: null, date: "", slot: "", age: "", reason: "", temperature: null, symptoms: []});
    setDraft("");
    setLoading(false);
    setListening(false);
    setVoiceError("");
    setBookedAppointment(null);
    latestPromptRef.current = "";
  };

  const start = async () => {
    reset();
    setLoading(true);
    try {
      const records = await api("/hospitals");
      setHospitals(records);
      if (!records.length) {
        setStep("idle");
        say("I’m sorry, there are no verified hospitals accepting appointments right now. Please check back with us shortly.");
        return;
      }
      const prompt = `Good day, and welcome to CityCare Reception. I would be glad to help you schedule your appointment. You may speak, type, or select an option on screen at any time. ${stepDefinition("hospital").question}`;
      ask("hospital", prompt);
    } catch (error) {
      setVoiceError(error.message || "Unable to load hospitals. Please try again.");
      setStep("idle");
    } finally {
      setLoading(false);
    }
  };

  const refreshSlots = async (date = answers.date) => {
    const result = await api(`/hospitals/${answers.hospital.id}/doctors/${answers.doctor.id}/slots?date=${encodeURIComponent(date)}`);
    let available = result.slots || [];
    if (date === localIsoDate(new Date())) {
      const now = new Date();
      available = available.filter(slot => {
        const [hour, minute] = slot.split(":").map(Number);
        const start = new Date(now);
        start.setHours(hour, minute, 0, 0);
        return start > now;
      });
    }
    setSlots(available);
    return available;
  };

  const selectHospital = async hospital => {
    stopSpeaking();
    setAnswers(current => ({...current, hospital, doctor: null, date: "", slot: ""}));
    setDoctors([]);
    setSlots([]);
    setLoading(true);
    setVoiceError("");
    try {
      const result = await api(`/hospitals/${hospital.id}/doctors`);
      setDoctors(result);
      if (!result.length) {
        ask("hospital", `I’m sorry, ${hospital.name} does not have any verified doctors available for booking at the moment. Please choose another hospital from the list.`);
        return;
      }
      ask("doctor", `Thank you, I have selected ${hospital.name}. ${stepDefinition("doctor").question} You may also pick a doctor from the list on screen.`);
    } catch (error) {
      ask("hospital", error.message || "I’m sorry, I had trouble loading the doctors for that hospital. Could you please select the hospital again?");
    } finally {
      setLoading(false);
    }
  };

  const selectDoctor = doctor => {
    stopSpeaking();
    setAnswers(current => ({...current, doctor, date: "", slot: ""}));
    ask("date", `Certainly, ${getDoctorLabel(doctor)}. ${stepDefinition("date").question}`);
  };

  const selectDate = async isoDate => {
    stopSpeaking();
    setAnswers(current => ({...current, date: isoDate, slot: ""}));
    setLoading(true);
    setVoiceError("");
    try {
      const available = await refreshSlots(isoDate);
      if (!available.length) {
        ask("date", `I’m sorry, there are no open slots left on ${spokenDateLabel(isoDate)}. Please choose another date within the next seven days.`);
        return;
      }
      ask("slot", `Thank you. Here are the available times for ${spokenDateLabel(isoDate)}. ${stepDefinition("slot").question}`);
    } catch (error) {
      ask("date", error.message || "I’m sorry, I couldn’t check availability for that date. Please try another date.");
    } finally {
      setLoading(false);
    }
  };

  const selectSlot = slot => {
    stopSpeaking();
    setAnswers(current => ({...current, slot}));
    ask("age", `Very well, I have noted ${slot}. ${stepDefinition("age").question}`);
  };

  const submitBooking = async () => {
    if (!answers.hospital || !answers.doctor || !answers.date || !answers.slot) return;
    stopSpeaking();
    setStep("submitting");
    setLoading(true);
    setVoiceError("");
    try {
      const result = await api("/appointments", {
        method: "POST",
        body: JSON.stringify({
          hospital_id: answers.hospital.id,
          doctor_id: answers.doctor.id,
          date: answers.date,
          slot: answers.slot,
          patient_age: Number(answers.age),
          reason: answers.reason,
          temperature: answers.temperature,
          symptoms: answers.symptoms,
        }),
      });
      setBookedAppointment(result);
      setStep("done");
      say(`Your appointment request has been placed for ${spokenDateLabel(answers.date)} at ${answers.slot} with ${getDoctorLabel(answers.doctor)} at ${answers.hospital.name}. It is now awaiting the doctor’s confirmation. Thank you for choosing CityCare.`);
    } catch (error) {
      if (error.status === 409) {
        try {
          const patientAppointments = await api("/appointments/me");
          const existing = patientAppointments.find(item => item.hospital_id === answers.hospital.id && item.doctor_id === answers.doctor.id && item.date === answers.date && item.slot === answers.slot && ["booked", "confirmed"].includes(item.status));
          if (existing) {
            setBookedAppointment(existing);
            setStep("done");
            say(`Your appointment request for ${spokenDateLabel(answers.date)} at ${answers.slot} is already saved in your appointments.`);
            return;
          }
        } catch { /* the live-slot refresh below still handles a conflict */ }
        try {
          const available = await refreshSlots();
          if (available.length) {
            ask("slot", `I’m sorry, that time slot was just reserved by another patient, so your appointment was not created. The remaining open times are ${available.join(", ")}. Which one would you prefer?`);
          } else {
            setAnswers(current => ({...current, slot: ""}));
            ask("date", "I’m sorry, that slot was just reserved and no times remain for that date. Your appointment was not created. Please choose another date within the next seven days.");
          }
        } catch (refreshError) {
          setAnswers(current => ({...current, slot: ""}));
          ask("date", refreshError.message || "I’m sorry, that slot was just reserved, so your appointment was not created. Please select another date.");
        }
      } else {
        const message = error.message || "I wasn’t able to submit the booking. Please review the details and try again.";
        setVoiceError(message);
        ask("confirm", `I’m sorry, the booking could not be completed. ${message} Would you like to try confirming again, or start over?`);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAnswer = async rawAnswer => {
    const answer = String(rawAnswer || "").trim();
    if (!answer || loading || answerInProgressRef.current) return;
    answerInProgressRef.current = true;
    stopSpeaking();
    stopListening();
    try {
      setDraft("");
      setVoiceError("");
      const normalized = normalize(answer);
      say(answer, "user");
      if (CANCEL_WORDS.test(normalized)) {
        reset(true);
        return;
      }

      if (step === "hospital") {
        const cleanQuery = stripFillerWords(answer, ["hospital", "clinic", "centre", "center"]);
        const compactAnswer = (cleanQuery || normalized).replace(/\s/g, "");
        const hospitalMatches = hospital => {
          const compactName = normalize(hospital.name).replace(/\s/g, "");
          const cleanName = stripFillerWords(hospital.name, ["hospital", "clinic", "centre", "center"]).replace(/\s/g, "");
          return (
            normalize(getHospitalLabel(hospital)) === normalized ||
            normalize(hospital.name) === normalized ||
            (compactAnswer.length >= 3 && (compactAnswer.includes(compactName) || compactName.includes(compactAnswer) || (cleanName && (compactAnswer.includes(cleanName) || cleanName.includes(compactAnswer))))) ||
            (hospital.city && (normalize(hospital.city) === normalized || normalize(hospital.city) === cleanQuery))
          );
        };
        const exact = hospitals.filter(hospital => normalize(getHospitalLabel(hospital)) === normalized || normalize(hospital.name) === normalized);
        const matches = exact.length ? exact : hospitals.filter(hospitalMatches);
        if (matches.length === 1) return await selectHospital(matches[0]);
        if (!matches.length) {
          const result = await askModel("hospital", answer, hospitals.map(hospital => ({id: hospital.id, label: getHospitalLabel(hospital)})));
          const chosen = result.status === "matched" && hospitals.find(hospital => hospital.id === result.value);
          if (chosen) return await selectHospital(chosen);
        }
        ask("hospital", matches.length > 1 ? "I found more than one hospital matching that. Could you please select the exact hospital from the list on screen?" : "I’m sorry, I couldn’t match that to a verified hospital. Please select one from the list or share its name again.");
        return;
      }

      if (step === "doctor") {
        const cleanQuery = stripFillerWords(answer, ["dr", "doctor"]);
        const label = doctor => normalize(getDoctorLabel(doctor));
        const fullName = doctor => normalize(`${doctor.first_name} ${doctor.last_name}`);
        const exact = doctors.filter(doctor => label(doctor) === normalized || fullName(doctor) === normalized || (cleanQuery && fullName(doctor) === cleanQuery));
        const matches = exact.length
          ? exact
          : doctors.filter(doctor => label(doctor).includes(normalized) || (cleanQuery.length >= 3 && label(doctor).includes(cleanQuery)) || (doctor.specialization && (normalize(doctor.specialization) === normalized || normalize(doctor.specialization) === cleanQuery)));
        if (matches.length === 1) return selectDoctor(matches[0]);
        if (!matches.length) {
          const result = await askModel("doctor", answer, doctors.map(doctor => ({id: doctor.id, label: getDoctorLabel(doctor)})));
          const chosen = result.status === "matched" && doctors.find(doctor => doctor.id === result.value);
          if (chosen) return selectDoctor(chosen);
        }
        ask("doctor", matches.length > 1 ? "I found more than one doctor matching that. Could you please choose the doctor you’d like from the list?" : "I’m sorry, I couldn’t match that to an approved doctor at this hospital. Please select one from the list or repeat the doctor’s name.");
        return;
      }

      if (step === "date") {
        let date = parseSpokenDate(answer);
        if (!date) {
          const result = await askModel("date", answer);
          if (result.status === "matched") date = parseSpokenDate(result.value);
        }
        if (!date) {
          ask("date", "I’m sorry, I couldn’t confirm a valid date within our booking window. Please say today, tomorrow, or a date within the next seven days—for example, December 18.");
          return;
        }
        return await selectDate(date);
      }

      if (step === "slot") {
        let slot = parseSpokenSlot(answer, slots);
        if (!slot) {
          try {
            const latest = await refreshSlots();
            if (!latest.length) return ask("date", "I’m sorry, that date no longer has any open times. Please choose another date within the next seven days.");
            const result = await askModel("slot", answer, latest.map(value => ({id: value, label: value})));
            if (result.status === "matched" && latest.includes(result.value)) slot = result.value;
            if (slot) return selectSlot(slot);
            return ask("slot", `I’m sorry, I couldn’t match that to an open slot. The available times are ${latest.join(", ")}. Which time would you prefer?`);
          } catch (error) {
            return ask("slot", error.message || "I’m sorry, I couldn’t verify that time. Please select one of the available times on screen.");
          }
        }
        const latest = await refreshSlots();
        if (!latest.includes(slot)) {
          if (!latest.length) return ask("date", "I’m sorry, that slot just became unavailable and no other times remain on this date. Please choose another date.");
          return ask("slot", `I’m sorry, that time is no longer available. The remaining times are ${latest.join(", ")}. Which one would you prefer?`);
        }
        return selectSlot(slot);
      }

      if (step === "age") {
        const age = parseNumberWords(answer);
        if (age === null || age < 0 || age > 120) return ask("age", "I didn’t quite catch the patient’s age. Could you please say the age in years?");
        setAnswers(current => ({...current, age}));
        return ask("reason", `Thank you. ${stepDefinition("reason").question}`);
      }

      if (step === "reason") {
        if (answer.length < 10) return ask("reason", "That isn’t quite enough detail for the doctor. Could you please tell me a little more about why you’re visiting?");
        if (answer.length > 1000) return ask("reason", "Thank you, that’s quite a lot of detail—could you please share a shorter summary of your main concern?");
        setAnswers(current => ({...current, reason: answer}));
        return ask("temperature", `Noted, thank you. ${stepDefinition("temperature").question}`);
      }

      if (step === "temperature") {
        let temperature = null;
        if (!/\b(skip|none|don't know|do not know|not sure|no)\b/i.test(answer)) {
          const value = answer.match(/\d{2,3}(?:\.\d+)?/);
          if (!value) return ask("temperature", "I’m sorry, I didn’t catch a temperature value. Please say it in Celsius or Fahrenheit, or simply say skip.");
          temperature = Number(value[0]);
          if (/celsius|degree c|degrees c|°c|\bcentigrade\b/i.test(answer) || (temperature >= 30 && temperature <= 43)) temperature = Math.round((temperature * 9 / 5 + 32) * 10) / 10;
          if (temperature < 95 || temperature > 110) return ask("temperature", "That temperature doesn’t seem right. Could you please repeat it in Celsius or Fahrenheit, or say skip?");
        }
        setAnswers(current => ({...current, temperature}));
        return ask("symptoms", `Thank you. ${stepDefinition("symptoms").question}`);
      }

      if (step === "symptoms") {
        const symptoms = SYMPTOM_SKIP.test(normalized) ? [] : answer.split(/,|\band\b|\balso\b/i).map(value => value.trim()).filter(Boolean).slice(0, 12);
        const summary = `Thank you for those details. Before I submit your request, please review everything with me: ${getHospitalLabel(answers.hospital)}, with ${getDoctorLabel(answers.doctor)}, on ${spokenDateLabel(answers.date)} at ${answers.slot}. Patient age: ${answers.age}. Reason for visit: ${answers.reason}. Temperature: ${answers.temperature === null ? "not provided" : `${answers.temperature} degrees Fahrenheit`}. Symptoms: ${symptoms.length ? symptoms.join(", ") : "none reported"}. Would you like me to place this appointment request now?`;
        setAnswers(current => ({...current, symptoms}));
        return ask("confirm", summary);
      }

      if (step === "confirm") {
        if (CONFIRM_YES.test(normalized)) return await submitBooking();
        if (CONFIRM_NO.test(normalized)) {
          setStep("idle");
          latestPromptRef.current = "Understood—no appointment was booked. Please select Start a new booking whenever you would like to make changes or begin again.";
          return say("Understood—no appointment was booked. Please select Start a new booking whenever you would like to make changes or begin again.");
        }
        return ask("confirm", "Please say yes if you would like me to submit this appointment request, or no to stop without booking.");
      }
    } finally {
      answerInProgressRef.current = false;
    }
  };

  answerHandlerRef.current = handleAnswer;

  const handleTextSubmit = event => {
    event.preventDefault();
    if (!draft.trim() || loading) return;
    handleAnswer(draft);
  };

  const toggleVoiceMute = () => {
    if (!voiceMuted) {
      stopSpeaking();
    }
    setVoiceMuted(current => !current);
  };

  const visibleChoices = step === "hospital"
    ? hospitals.map(hospital => ({key: hospital.id, label: getHospitalLabel(hospital), action: () => { stopSpeaking(); say(getHospitalLabel(hospital), "user"); selectHospital(hospital); }}))
    : step === "doctor"
      ? doctors.map(doctor => ({key: doctor.id, label: getDoctorLabel(doctor), action: () => { stopSpeaking(); say(getDoctorLabel(doctor), "user"); selectDoctor(doctor); }}))
      : step === "date"
        ? [0, 1, 2].map(offset => {
            const target = new Date();
            target.setDate(target.getDate() + offset);
            const iso = localIsoDate(target);
            const label = offset === 0 ? "Today" : offset === 1 ? "Tomorrow" : target.toLocaleDateString("en-IN", {weekday: "short", day: "numeric", month: "short"});
            return {key: iso, label, action: () => { stopSpeaking(); say(label, "user"); selectDate(iso); }};
          })
        : step === "slot"
          ? slots.map(slot => ({key: slot, label: slot, action: () => handleAnswer(slot)}))
          : step === "temperature"
            ? [{key: "skip-temperature", label: "Skip temperature", action: () => handleAnswer("skip")}]
            : step === "symptoms"
              ? [{key: "no-symptoms", label: "No symptoms", action: () => handleAnswer("none")}]
              : step === "confirm"
                ? [{key: "confirm-yes", label: "Yes, book appointment", action: () => handleAnswer("yes")}, {key: "confirm-no", label: "No, cancel", action: () => handleAnswer("no")}]
                : [];

  const repeatPrompt = () => {
    if (!latestPromptRef.current) return;
    say(latestPromptRef.current, "assistant", {listenAfter: true});
  };

  const startOver = () => reset();

  const currentIndex = stepNumber(step);
  const completedCount = step === "done" ? BOOKING_STEPS.length : Math.max(0, currentIndex - 1);
  const progressPercent = Math.round((completedCount / BOOKING_STEPS.length) * 100);
  const hasCapturedDetails = Boolean(answers.hospital || answers.doctor || answers.date || answers.slot || answers.age !== "");

  return (
    <section className="voice-booking-page">
      <Link className="voice-back-link" to="/dashboard"><ArrowLeft size={16}/> Back to dashboard</Link>

      <div className="voice-booking-head">
        <div className="voice-booking-heading">
          <p className="eyebrow">CITYCARE RECEPTION DESK</p>
          <h1>Book with our voice receptionist</h1>
          <p className="muted">I’ll walk you through each detail politely, check live doctor availability, and confirm everything before booking.</p>
        </div>
        <div className="voice-audio-toggles">
          <button type="button" className={`voice-pill-toggle ${!voiceMuted ? "active" : ""}`} onClick={toggleVoiceMute} title={voiceMuted ? "Unmute receptionist voice" : "Mute receptionist voice"}>
            {voiceMuted ? <VolumeX size={16}/> : <Volume2 size={16}/>}
            <span>{voiceMuted ? "Voice muted" : isSpeaking ? "Speaking…" : "Voice on"}</span>
          </button>
          {speechSupported && (
            <button type="button" className={`voice-pill-toggle ${autoListen ? "active" : ""}`} onClick={() => setAutoListen(current => !current)} title="Automatically listen after the receptionist finishes asking a question">
              <Headphones size={16}/>
              <span>{autoListen ? "Hands-free on" : "Hands-free off"}</span>
            </button>
          )}
        </div>
      </div>

      <div className="voice-progress panel" aria-label="Booking steps">
        <div className="voice-progress-header">
          <div>
            <p className="eyebrow">STEP BY STEP BOOKING</p>
            <p className="voice-current-step">
              {step === "done"
                ? "All 9 steps complete — appointment request submitted"
                : stepDefinition(step)
                  ? <><b>Step {currentIndex} of {BOOKING_STEPS.length}:</b> {stepDefinition(step).title}</>
                  : "Ready when you are — 9 quick guided steps"}
            </p>
          </div>
          <span className="voice-progress-pct">{progressPercent}%</span>
        </div>

        <div className="voice-progress-track" aria-hidden="true">
          <div className="voice-progress-fill" style={{width: `${progressPercent}%`}}/>
        </div>

        <ol className="voice-stepper">
          {BOOKING_STEPS.map((item, index) => {
            const finished = step === "done" || (currentIndex > 0 && index + 1 < currentIndex);
            const active = currentIndex === index + 1 || (step === "submitting" && index === BOOKING_STEPS.length - 1);
            return (
              <li key={item.id} className={finished ? "complete" : active ? "active" : ""} aria-current={active ? "step" : undefined}>
                <span className="voice-step-badge">{finished ? <CheckCircle2 size={14}/> : index + 1}</span>
                <span className="voice-step-label">{item.title}</span>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="voice-booking-grid">
        <section className="voice-transcript panel" aria-live="polite" aria-label="Booking conversation">
          {!messages.length ? (
            <div className="voice-intro">
              <div className="voice-icon"><Mic size={26}/></div>
              <h2>Welcome to CityCare Reception</h2>
              <p className="muted">Tell me your preferred hospital, doctor, and time, and I will check live availability and prepare your appointment request.</p>
              <button className="primary" onClick={start} disabled={loading}>{loading ? "Checking hospitals…" : "Speak with receptionist"}</button>
            </div>
          ) : (
            <div className="voice-messages">
              {messages.map(message => (
                <div key={message.id} className={`voice-message ${message.role}`}>
                  {message.role === "assistant" && <span className="voice-message-sender"><Sparkles size={12}/> CityCare Reception</span>}
                  <div>{message.text}</div>
                </div>
              ))}
              {loading && (
                <div className="voice-status">
                  <span className="voice-spinner"/>
                  <span>Checking CityCare records…</span>
                </div>
              )}
              {step === "done" && bookedAppointment && (
                <div className="voice-success-card">
                  <CheckCircle2 size={22}/>
                  <div>
                    <b>Appointment request saved</b>
                    <span>{spokenDateLabel(bookedAppointment.date)} at {bookedAppointment.slot}</span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef}/>
            </div>
          )}
        </section>

        <div className="voice-sidebar">
          <section className="voice-controls panel">
            <h2>Conversation controls</h2>
            <p className="muted">
              {listening
                ? "Listening for your answer… speak naturally."
                : speechSupported
                  ? "Speak, type, or tap any suggested option below."
                  : "Voice recognition is unavailable in this browser; type or tap options below."}
            </p>
            {voiceError && <div className="error voice-error" role="alert">{voiceError}</div>}

            {step !== "idle" && step !== "done" && step !== "submitting" && (
              <>
                {speechSupported && (
                  <button
                    type="button"
                    className={`voice-mic-button ${listening ? "listening" : ""}`}
                    onClick={listening ? stopListening : startListening}
                    disabled={loading}
                  >
                    {listening ? <MicOff size={20}/> : <Mic size={20}/>}
                    {listening ? "Listening… tap to stop" : "Tap to speak"}
                  </button>
                )}
                {!speechSupported && <div className="voice-fallback-note">Use the answer box or quick options below for each question.</div>}

                <div className="voice-secondary-actions">
                  <button type="button" className="voice-repeat-button" onClick={repeatPrompt} disabled={!latestPromptRef.current}>
                    <Volume2 size={16}/> Repeat
                  </button>
                  <button type="button" className="voice-reset-button" onClick={startOver} disabled={loading}>
                    <RotateCcw size={16}/> Start over
                  </button>
                </div>

                <form className="voice-text-form" onSubmit={handleTextSubmit}>
                  <label htmlFor="voice-booking-answer">Or type your answer</label>
                  <div className="voice-answer-row">
                    <input
                      id="voice-booking-answer"
                      value={draft}
                      onChange={event => setDraft(event.target.value)}
                      disabled={loading}
                      placeholder="Type an answer…"
                    />
                    <button className="primary" aria-label="Submit answer" disabled={loading || !draft.trim()}><Send size={17}/></button>
                  </div>
                </form>

                {visibleChoices.length > 0 && (
                  <div className="voice-choice-list">
                    <p>{step === "hospital" ? "Verified hospitals" : step === "doctor" ? "Available doctors" : step === "date" ? "Quick dates" : step === "slot" ? "Live available times" : "Quick answer"}</p>
                    <div className={step === "slot" || step === "date" ? "voice-chip-grid" : "voice-choice-stack"}>
                      {visibleChoices.slice(0, 8).map(choice => (
                        <button type="button" key={choice.key} onClick={choice.action} disabled={loading}>{choice.label}</button>
                      ))}
                    </div>
                    {visibleChoices.length > 8 && <small>Speak or type the name to narrow down more options.</small>}
                  </div>
                )}
              </>
            )}

            {(step === "idle" && messages.length > 0) && (
              <button type="button" className="primary voice-full-btn" onClick={start} disabled={loading}>
                <RotateCcw size={17}/> Start a new booking
              </button>
            )}
            {step === "done" && (
              <div className="voice-done-actions">
                <Link className="primary" to="/appointments"><CalendarCheck size={18}/> View my appointments</Link>
                <button type="button" className="voice-reset-button" onClick={startOver}><RotateCcw size={16}/> Book another appointment</button>
              </div>
            )}
            {step === "submitting" && <div className="voice-status"><span className="voice-spinner"/> Submitting your booking…</div>}
            {step === "idle" && !messages.length && <Link className="voice-form-link" to="/hospitals">Prefer the standard booking form?</Link>}
            {step !== "idle" && step !== "done" && <p className="voice-cancel-help"><Mic size={14}/> Say “cancel” at any time to stop without booking.</p>}
          </section>

          {hasCapturedDetails && (
            <section className="voice-summary-card panel" aria-label="Captured appointment details">
              <p className="eyebrow">BOOKING SUMMARY</p>
              <dl>
                {answers.hospital && <div><dt>Hospital</dt><dd>{answers.hospital.name}</dd></div>}
                {answers.doctor && <div><dt>Doctor</dt><dd>{getDoctorLabel(answers.doctor)}</dd></div>}
                {answers.date && <div><dt>Date</dt><dd>{spokenDateLabel(answers.date)}</dd></div>}
                {answers.slot && <div><dt>Time</dt><dd>{answers.slot}</dd></div>}
                {answers.age !== "" && <div><dt>Age</dt><dd>{answers.age} yrs</dd></div>}
                {answers.reason && <div><dt>Reason</dt><dd>{answers.reason}</dd></div>}
                {answers.temperature !== null && <div><dt>Temp</dt><dd>{answers.temperature} °F</dd></div>}
                {answers.symptoms.length > 0 && <div><dt>Symptoms</dt><dd>{answers.symptoms.join(", ")}</dd></div>}
              </dl>
            </section>
          )}
        </div>
      </div>

      <p className="voice-privacy-note" role="note">
        Voice recognition uses your browser’s speech service; CityCare does not save audio recordings. If an answer is unclear on hospital, doctor, date, or time, only that text is sent to Gemini for matching.
      </p>
    </section>
  );
}
