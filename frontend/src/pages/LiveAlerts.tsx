import { useEffect, useState } from "react";

import Alerts from "./Alerts";
import {
  captureService,
  type SignatureAlert,
} from "../services/captureService";
import type { Alert } from "../types/monitoring";

// How often the page asks the backend for new alerts.
const REFRESH_INTERVAL_MS = 5000;

type DisplayAlert = Partial<Alert> & Pick<Alert, "id">;

// Turn "port_scan" into "Port Scan".
function formatAttackType(attackType: string | null): string {
  if (!attackType) {
    return "Signature Detection";
  }

  const words = attackType.split("_");
  const formattedWords: string[] = [];

  for (const word of words) {
    if (word.length > 0) {
      formattedWords.push(
        word.charAt(0).toUpperCase() + word.slice(1),
      );
    }
  }

  return formattedWords.join(" ");
}

// Show the time in the user's local format when it is a valid date.
function formatAlertTime(timestamp: string): string {
  const date = new Date(timestamp);

  if (Number.isNaN(date.getTime())) {
    return timestamp;
  }

  return date.toLocaleString();
}

// Convert backend signature alerts into the shape the Alerts page shows.
function toDisplayAlerts(
  signatureAlerts: SignatureAlert[],
): DisplayAlert[] {
  const displayAlerts: DisplayAlert[] = [];

  for (let i = 0; i < signatureAlerts.length; i++) {
    const signatureAlert = signatureAlerts[i];

    const displayAlert: DisplayAlert = {
      id: i + 1,
      ip: signatureAlert.source_ip,
      destinationIp: signatureAlert.destination_ip,
      portsScanned: signatureAlert.ports_scanned,
      attackType: formatAttackType(signatureAlert.attack_type),
      timestamp: formatAlertTime(signatureAlert.timestamp),
      reason: signatureAlert.reason,
      detectionMethod: "signature",
    };

    // Newer alerts have a classification. Older ones only have severity.
    let level = signatureAlert.severity;

    if (signatureAlert.classification) {
      level = signatureAlert.classification;
    }

    if (level === "low" || level === "medium" || level === "high") {
      displayAlert.severity = level;
    }

    if (typeof signatureAlert.threat_score === "number") {
      displayAlert.threatScore = signatureAlert.threat_score;
    }

    displayAlerts.push(displayAlert);
  }

  return displayAlerts;
}

export default function LiveAlerts() {
  const [alerts, setAlerts] = useState<DisplayAlert[]>([]);
  const [captureRunning, setCaptureRunning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadAlerts() {
      try {
        const response = await captureService.getSignatureAlerts();

        if (!active) {
          return;
        }

        setAlerts(toDisplayAlerts(response.alerts));
        setCaptureRunning(response.capture_running);
        setError("");
      } catch (e) {
        if (!active) {
          return;
        }

        if (e instanceof Error) {
          setError(e.message);
        } else {
          setError("Unable to load security alerts");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadAlerts();

    const timer = window.setInterval(() => {
      void loadAlerts();
    }, REFRESH_INTERVAL_MS);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  if (loading) {
    return (
      <main className="page">
        <h1>Threat Alerts</h1>
        <p>Loading security alerts...</p>
      </main>
    );
  }

  let captureMessage =
    "Network capture is stopped. Start a capture in the Security Console to detect new threats.";

  if (captureRunning) {
    captureMessage =
      "Network capture is running. New alerts appear here automatically.";
  }

  let errorMessage = "";

  if (error) {
    errorMessage = "Unable to load security alerts: " + error;
  }

  return (
    <Alerts
      alerts={alerts}
      statusMessage={captureMessage}
      errorMessage={errorMessage}
    />
  );
}
