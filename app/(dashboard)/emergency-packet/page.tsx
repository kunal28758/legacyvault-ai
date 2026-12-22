import type { Metadata } from "next";

import { EmergencyPacketView } from "./_components/emergency-packet-view";

export const metadata: Metadata = { title: "Emergency Packet" };

export default function EmergencyPacketPage() {
  return <EmergencyPacketView />;
}
