import { MarketView } from "@/components/market-view";

export default async function Page({
  params,
}: {
  params: Promise<{ address: string }>;
}) {
  const { address } = await params;
  return <MarketView address={address} />;
}
