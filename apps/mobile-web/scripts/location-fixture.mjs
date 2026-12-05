// Browser tests never send fixture coordinates to a live provider.
export const scopeFixture = [
  { name: "海南省", adcode: "460000", level: "province" },
  { name: "海口市", adcode: "460100", level: "city" },
  { name: "秀英区", adcode: "460105", level: "district" },
  { name: "长流镇", adcode: "460105", level: "street" },
];
export async function mockLocationServices(
  context,
  { ipCity, gpsCity = "海口市" } = {},
) {
  await context.route("https://api.ipify.org/**", (r) =>
    r.fulfill({ json: { ip: "1.2.3.4" } }),
  );
  await context.route("**/api/v1/geo/location", (r) => {
    const body = r.request().postDataJSON(),
      city = body.coordinates ? gpsCity : ipCity;
    return r.fulfill({
      json: {
        locatedCity: city,
        ...(body.coordinates
          ? { coordinates: body.coordinates, rawCoordinates: body.coordinates }
          : city
            ? { approximateCoordinates: { latitude: 18.25, longitude: 109.5 } }
            : {}),
        scope: city === "海口市" ? scopeFixture : [],
      },
    });
  });
}
export async function mockVenueSearch(context) {
  await context.route("**/api/v1/geo/search", (route) => {
    const { keywords } = route.request().postDataJSON();
    return route.fulfill({
      json: {
        data: [
          {
            id: `test-${keywords}`,
            name: keywords,
            address: `海口市${keywords}`,
            city: "海口市",
            province: "海南省",
            district: "秀英区",
            adcode: "460105",
            latitude: 20.03,
            longitude: 110.2,
            coordinateSystem: "gcj02",
          },
        ],
        nextPage: null,
      },
    });
  });
}
