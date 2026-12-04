
"""
AEGIS — Live Network Capture Service

Captures live network traffic using TShark and provides
bounded, in-memory packet statistics.

Features:
- Start and stop live packet capture
- Extract TCP SYN, ACK, FIN, and RST flags
- Support 13-field legacy and 14-field TShark packet records
- Track packet counts, bytes, protocols, and source IPs
- Forward packets to the network flow aggregator
- Flush remaining flows when supported by FlowBridge
"""

import subprocess
import threading
from collections import Counter, deque
from datetime import UTC, datetime

from .flow_bridge import FlowBridge
from .interface_service import (
    get_tshark_path,
    resolve_capture_interface,
)


def parse_tcp_flag(value):
    """Parse TShark TCP flags in numeric or boolean-text form.

    TShark may emit "True"/"False" or "1"/"0" depending on its
    output settings/version. Preserve None for absent or invalid values
    so an unknown ACK is never mistaken for an ACK=0 SYN attempt.
    """
    if value is None:
        return None

    normalized = str(value).strip().lower()
    if normalized in ("1", "true"):
        return True
    if normalized in ("0", "false"):
        return False
    return None


class CaptureService:
    def __init__(self):
        self.process = None
        self.interface = None

        self._lock = threading.RLock()
        self._generation = 0

        self.flow_bridge = FlowBridge()

        self._reset_stats()

    # ==================================================
    # RESET PACKET STATISTICS
    # ==================================================

    def _reset_stats(self):
        self.packet_count = 0
        self.total_bytes = 0
        self.protocols = Counter()
        self.source_ips = Counter()

        self.recent_packets = deque(maxlen=25)

        self.last_packet_at = None
        self.last_error = None

    # ==================================================
    # CAPTURE STATUS
    # ==================================================

    def is_running(self):
        with self._lock:
            return (
                self.process is not None
                and self.process.poll() is None
            )

    # ==================================================
    # BUILD TSHARK COMMAND
    # ==================================================

    def _build_command(self, interface):
        return [
            get_tshark_path(),
            "-i",
            interface,
            "-l",
            "-n",
            "-T",
            "fields",
            "-E",
            "separator=|",
            "-E",
            "occurrence=f",
            "-e",
            "frame.time_epoch",
            "-e",
            "ip.src",
            "-e",
            "ipv6.src",
            "-e",
            "ip.dst",
            "-e",
            "ipv6.dst",
            "-e",
            "frame.len",
            "-e",
            "tcp.srcport",
            "-e",
            "tcp.dstport",
            "-e",
            "udp.srcport",
            "-e",
            "udp.dstport",
            "-e",
            "tcp.flags.syn",
            "-e",
            "tcp.flags.ack",
            "-e",
            "tcp.flags.fin",
            "-e",
            "tcp.flags.reset",
        ]

    # ==================================================
    # START PACKET CAPTURE
    # ==================================================

    def start(self, interface_selector):
        with self._lock:
            if self.is_running():
                raise RuntimeError(
                    "Packet capture is already running."
                )

            interface = resolve_capture_interface(
                interface_selector
            )

            command = self._build_command(interface)

            try:
                process = subprocess.Popen(
                    command,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.DEVNULL,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    bufsize=1,
                )
            except OSError as exc:
                raise RuntimeError(
                    "Unable to start packet capture."
                ) from exc

            self._generation += 1
            generation = self._generation

            self.process = process
            self.interface = interface

            self._reset_stats()
            self.flow_bridge.reset()

            if process.stdout is not None:
                threading.Thread(
                    target=self._read_packets,
                    args=(process, generation),
                    daemon=True,
                    name="tshark-packet-reader",
                ).start()

            return {
                "status": "running",
                "interface": interface,
            }

    # ==================================================
    # READ AND PROCESS CAPTURED PACKETS
    # ==================================================

    def _read_packets(self, process, generation):
        try:
            for line in process.stdout:
                parts = line.rstrip("\r\n").split("|")

                # --------------------------------------
                # SUPPORT LEGACY AND CURRENT FORMATS
                # --------------------------------------

                if len(parts) == 13:
                    # Legacy records do not contain the
                    # TCP ACK field at position 11.
                    parts.insert(11, "")

                elif len(parts) != 14:
                    # Skip malformed records.
                    continue

                (
                    epoch,
                    src4,
                    src6,
                    dst4,
                    dst6,
                    size,
                    tcp_source,
                    tcp_dest,
                    udp_source,
                    udp_dest,
                    tcp_syn,
                    tcp_ack,
                    tcp_fin,
                    tcp_rst,
                ) = parts

                # --------------------------------------
                # VALIDATE PACKET DATA
                # --------------------------------------

                try:
                    length = int(size)

                    timestamp = datetime.fromtimestamp(
                        float(epoch),
                        tz=UTC,
                    ).isoformat()

                except (
                    ValueError,
                    OverflowError,
                    OSError,
                ):
                    continue

                # --------------------------------------
                # DETERMINE PROTOCOL
                # --------------------------------------

                if tcp_source or tcp_dest:
                    protocol = "TCP"

                elif udp_source or udp_dest:
                    protocol = "UDP"

                else:
                    protocol = "OTHER"

                # --------------------------------------
                # IDENTIFY SOURCE AND DESTINATION
                # --------------------------------------

                source = src4 or src6
                destination = dst4 or dst6

                # --------------------------------------
                # CONSTRUCT PACKET RECORD
                # --------------------------------------

                packet = {
                    "timestamp": timestamp,
                    "source_ip": source,
                    "destination_ip": destination,
                    "protocol": protocol,
                    "length": length,
                    "source_port": (
                        tcp_source or udp_source or None
                    ),
                    "destination_port": (
                        tcp_dest or udp_dest or None
                    ),
                    # TShark can emit True/False or 1/0.
                    # Keep SYN/FIN/RST as booleans for the
                    # existing flow-processing interface.
                    "tcp_syn": parse_tcp_flag(tcp_syn) is True,

                    # Unknown ACK values must remain None:
                    # FlowBridge requires an explicit False
                    # before counting a SYN as a scan attempt.
                    "tcp_ack": parse_tcp_flag(tcp_ack),

                    "tcp_fin": parse_tcp_flag(tcp_fin) is True,
                    "tcp_rst": parse_tcp_flag(tcp_rst) is True,
                }

                # --------------------------------------
                # UPDATE PACKET STATISTICS
                # --------------------------------------

                with self._lock:
                    if generation != self._generation:
                        break

                    self.packet_count += 1
                    self.total_bytes += length

                    self.protocols[protocol] += 1

                    if source:
                        self.source_ips[source] += 1

                    self.recent_packets.appendleft(packet)

                    # Forward packet for flow aggregation
                    # and intrusion detection processing.
                    self.flow_bridge.add_packet(packet)

                    self.last_packet_at = timestamp

        except (OSError, UnicodeError) as exc:
            with self._lock:
                if generation == self._generation:
                    self.last_error = str(exc)

        finally:
            if process.stdout is not None:
                process.stdout.close()

    # ==================================================
    # GET LIVE CAPTURE STATISTICS
    # ==================================================

    def get_stats(self):
        with self._lock:
            running = self.is_running()

            return {
                "running": running,
                "interface": (
                    self.interface if running else None
                ),
                "packet_count": self.packet_count,
                "total_bytes": self.total_bytes,
                "observed_source_ips": len(self.source_ips),
                "protocols": dict(self.protocols),
                "top_source_ips": [
                    {
                        "ip": ip,
                        "packets": count,
                    }
                    for ip, count in self.source_ips.most_common(10)
                ],
                "recent_packets": list(
                    self.recent_packets
                ),
                "last_packet_at": self.last_packet_at,
                "last_error": self.last_error,
            }

    # ==================================================
    # CLEAR CAPTURE SESSION DATA
    # ==================================================

    def reset_session(self):
        """Clear the stored statistics, flows, and alerts.

        This only clears data kept in memory for the last
        capture session. It is not allowed while a capture
        is running.
        """
        with self._lock:
            if self.is_running():
                raise RuntimeError(
                    "Stop packet capture before clearing "
                    "session data."
                )

            self._reset_stats()
            self.flow_bridge.reset()

            return {
                "status": "reset",
                "message": "Capture session data cleared.",
            }

    # ==================================================
    # STOP PACKET CAPTURE
    # ==================================================

    def stop(self):
        with self._lock:
            if not self.is_running():
                raise RuntimeError(
                    "Packet capture is not running."
                )

            process = self.process
            stopped_interface = self.interface

            process.terminate()

            try:
                process.wait(timeout=5)

            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)

            self._generation += 1

            self.process = None
            self.interface = None

            # Compatibility with FlowBridge implementations
            # that do not support flushing.
            flush = getattr(
                self.flow_bridge,
                "flush",
                None,
            )

            if callable(flush):
                flush()

            return {
                "status": "stopped",
                "interface": stopped_interface or "",
            }


capture_service = CaptureService()
