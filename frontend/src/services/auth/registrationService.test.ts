import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { registerUser } from "./registrationService";

function jsonResponse(
  status: number,
  body: unknown,
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("registerUser", () => {
  it("returns the created user from the backend", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(201, {
        message: "User registered successfully.",
        user: {
          id: 1,
          username: "DemoUser",
          created_at: "2026-12-07T00:00:00",
        },
      }),
    );

    vi.stubGlobal("fetch", fetchMock);

    const result = await registerUser({
      username: "  DemoUser  ",
      password: "StrongPassword123!",
    });

    expect(result.user.username).toBe("DemoUser");

    const [, init] = fetchMock.mock.calls[0];

    expect(JSON.parse(init.body)).toEqual({
      username: "DemoUser",
      password: "StrongPassword123!",
    });
  });

  it("surfaces the duplicate-username conflict message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse(409, {
          detail: "Username already exists.",
        }),
      ),
    );

    await expect(
      registerUser({
        username: "demouser",
        password: "StrongPassword123!",
      }),
    ).rejects.toThrow("Username already exists.");
  });

  it("reports an unreachable registration service", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(
        new TypeError("Failed to fetch"),
      ),
    );

    await expect(
      registerUser({
        username: "demouser",
        password: "StrongPassword123!",
      }),
    ).rejects.toThrow(
      "Unable to reach the registration service.",
    );
  });
});
