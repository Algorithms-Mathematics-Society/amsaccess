// Without its settings the site must not reach out to the account service.
import assert from "node:assert/strict";
import test from "node:test";
import { app, setEnv } from "../helpers/app.mjs";

const NAMES = ["InitiateAuthCommand", "SignUpCommand", "ConfirmSignUpCommand", "ResendConfirmationCodeCommand"];

function cognito(env) {
  setEnv(env);
  const sent = [];
  const sdk = {
    CognitoIdentityProviderClient: class {
      async send(command) {
        sent.push(command.name);
        return {};
      }
    },
  };
  for (const name of NAMES)
    sdk[name] = class {
      constructor(input) {
        Object.assign(this, { name, input });
      }
    };
  const module = app({ modules: { "@aws-sdk/client-cognito-identity-provider": sdk } }).load("lib/server/cognito.ts");
  const calls = [
    () => module.signIn("a@example.test", "password"),
    () => module.signUp("a@example.test", "password", "A"),
    () => module.confirmSignUp("a@example.test", "000000"),
    () => module.resendCode("a@example.test"),
  ];
  return { calls, sent };
}

test("nothing is sent while a setting is missing, whichever form asks", async () => {
  for (const env of [
    {},
    { AMS_COGNITO_CLIENT_ID: "client" },
    { AMS_COGNITO_USER_POOL_ID: "pool" },
  ]) {
    const { calls, sent } = cognito(env);
    for (const call of calls)
      await assert.rejects(call, { code: "NOT_CONFIGURED", status: 503 });
    assert.deepEqual(sent, []);
  }
});

test("with both settings each form sends its own command", async () => {
  const { calls, sent } = cognito({ AMS_COGNITO_CLIENT_ID: "client", AMS_COGNITO_USER_POOL_ID: "pool" });
  for (const call of calls) await call().catch(() => {});
  assert.deepEqual(sent, NAMES);
});
