// Public, version-scoped explanation. Evidence and unresolved policy decisions:
// docs/privacy-reconciliation.md. Do not add enforcement mechanics here.
export const MONITORING_GUIDE_PATH = "/docs/what-access-checks-and-records";

export const assessmentInformation = {
  versionContext: "This explanation covers the desktop assessment flow reviewed in Access 6.3.0. Your organizer’s instructions should identify the version, required checks and arrangements for your round.",
  camera: "Face and phone checks run on your computer. Photos are sent to the assessment service for the round’s organizers to review: when you enter, about every two minutes during the session, when a check finds no face, more than one face or a possible phone, and when you finish. Photos that are due while there is no connection wait in the app, up to six of them, and are sent when the connection is back; they are lost if the app closes first. Images used to set up the face scan are separate and stay on your device. There is no face matching.",
  microphone: "The app requests microphone access during setup and when opening the live session media stream. Permission to use a microphone is not, by itself, evidence that audio is recorded or stored. In team rounds, your voice is sent live to your teammates through a relay server. The reviewed 6.3.0 flow does not include continuous audio, video or screen recording.",
  activity: "Session records can include window-focus changes, the names of known programs that were open, windows over the exam, second screens and screen sharing, connection status, device-check results, camera availability, presence-check outcomes and, from 6.2.3 on Linux, an exam page that had to be loaded again, with associated times. Events are queued on the device and sent to the assessment service.",
  cleanup: "From Access 6.1.2, the picture used to set up the face scan is kept in memory only and is not written to disk. Versions up to 6.1.1 stored it temporarily on the device; 6.1.2 attempts to remove what they left there when it starts, and a file-access problem can delay that. This cleanup does not delete separate session images or records already sent to the service.",
  decisions: [
    "Code judging can produce automated evaluation results.",
    "Required readiness and entry checks can prevent participation when they are not met.",
    "Session activity provides context for review. An activity flag alone is not proof of misconduct.",
    "Your organizer should explain how results are decided, how technical issues are considered and how to request a review.",
  ],
};

export const monitoringCategories = [
  {
    title: "Camera and presence",
    purpose: "Test the camera, check that one person is present, and look for a phone in view.",
    handling: "The checks run on the device. Photos are sent to the organizers for review at entry and exit, about every two minutes, and with camera alerts. Face scan setup images stay on the device. Access does not match faces; a person reviews the photos.",
  },
  {
    title: "Microphone",
    purpose: "Check microphone access and open the media stream used by the session.",
    handling: "Setup checks that the microphone works, and the level is measured on the device. In team rounds, voice is sent live to your teammates through a relay server. There is no continuous audio recording.",
  },
  {
    title: "Device and connection",
    purpose: "Check whether the computer and its environment meet the round’s requirements.",
    handling: "Operating system, app version, a device identifier and the results of permission, display, running-application and connection checks can be included in readiness reports sent before entry.",
  },
  {
    title: "Session activity",
    purpose: "Record events that help explain what happened during the assessment.",
    handling: "Focus changes, names of known programs that were open, windows over the exam, second screens, screen sharing, connection and camera status, presence results and other assessment-control events are queued locally and sent with timestamps. Failed delivery may leave records pending on the device.",
  },
  {
    title: "Answers and submissions",
    purpose: "Save work, evaluate submitted code and show results and attempt history.",
    handling: "Editor drafts are saved on your device and sent to the assessment service as you work. Code and any custom test input are also sent when you use Run or Submit; results and attempt history come from that service. A saved draft is different from a scored submission.",
  },
  {
    title: "Incident reports",
    purpose: "Help investigate a problem reported during a round.",
    handling: "A report can contain your description, session identifiers and time, device/display details, camera or presence status, and restricted-application findings. Check for a delivery confirmation; if sending is unconfirmed, use your organizer’s support channel.",
  },
];
