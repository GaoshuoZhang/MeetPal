// Browser regressions must not send simulated GPS coordinates to a live service.
export async function mockLocationServices(
  context,
  { ipCity, gpsCity = "海口市" } = {},
) {
  await context.route("https://ipwho.is/**", (route) =>
    route.fulfill({
      json: ipCity ? { success: true, city: ipCity } : { success: false },
    }),
  );
  await context.route("https://api.bigdatacloud.net/**", (route) => {
    const city = new URL(route.request().url()).searchParams.has("latitude")
      ? gpsCity
      : ipCity;
    return route.fulfill({ json: { city: city || "" } });
  });
}
