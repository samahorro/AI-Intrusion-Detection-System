import ThreatBadge from "../components/monitoring/ThreatBadge";
import { alerts as defaultAlerts } from "../data/mockData";
import type { Alert } from "../types/monitoring";

type DisplayAlert = Partial<Alert> & Pick<Alert, "id">;

type AlertsProps = {
  alerts?: DisplayAlert[];
  statusMessage?: string;
  errorMessage?: string;
};

export default function Alerts({
  alerts = defaultAlerts,
  statusMessage,
  errorMessage,
}: AlertsProps) {
  return (
    <main className="page">
      <h1>Threat Alerts</h1>

      {errorMessage && (
        <p role="alert">{errorMessage}</p>
      )}

      {statusMessage && (
        <p role="status">{statusMessage}</p>
      )}

      {alerts.length === 0 ? (
        <p>No security alerts available.</p>
      ) : (
        <div className="alert-cards">
          {alerts.map((alert) => (
            <article
              className="alert-card"
              key={alert.id}
            >
              {alert.severity ? (
                <ThreatBadge severity={alert.severity} />
              ) : (
                <p>Severity: Unavailable</p>
              )}

              <h3>{alert.attackType || "Unknown Event"}</h3>

              <p>
                <strong>Source IP:</strong>{" "}
                {alert.ip || "Unavailable"}
              </p>

              {alert.destinationIp && (
                <p>
                  <strong>Destination IP:</strong>{" "}
                  {alert.destinationIp}
                </p>
              )}

              {alert.detectionMethod !== "signature" && (
                <p>
                  <strong>Port:</strong>{" "}
                  {alert.port ?? "Unavailable"}
                </p>
              )}

              {typeof alert.portsScanned === "number" && (
                <p>
                  <strong>Ports Scanned:</strong>{" "}
                  {alert.portsScanned}
                </p>
              )}

              <p>
                <strong>Detected:</strong>{" "}
                {alert.timestamp || "Unavailable"}
              </p>

              {alert.detectionMethod !== "signature" && (
                <p>
                  <strong>AI Confidence:</strong>{" "}
                  {typeof alert.confidence === "number" &&
                  Number.isFinite(alert.confidence) &&
                  alert.confidence >= 0 &&
                  alert.confidence <= 1
                    ? `${Math.round(alert.confidence * 100)}%`
                    : "Unavailable"}
                </p>
              )}

              {typeof alert.threatScore === "number" && (
                <p>
                  <strong>Threat Score:</strong>{" "}
                  {alert.threatScore} / 100
                </p>
              )}

              {alert.detectionMethod && (
                <p>
                  <strong>Detection Method:</strong>{" "}
                  {alert.detectionMethod}
                </p>
              )}

              {alert.reason && (
                <p>
                  <strong>Reason:</strong>{" "}
                  {alert.reason}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </main>
  );
}