import { describe, expect, it } from 'vitest';
import { judgeLabels, rekognition, signAws } from './moderation.ts';

describe('AWS signature', () => {
  it('matches the worked example in the AWS documentation', async () => {
    const headers = await signAws(
      {
        method: 'GET',
        url: 'https://iam.amazonaws.com/?Action=ListUsers&Version=2010-05-08',
        headers: { 'content-type': 'application/x-www-form-urlencoded; charset=utf-8' },
        body: '',
      },
      {
        id: 'AKIDEXAMPLE',
        secret: ['wJalrXUtnFEMI', 'K7MDENG+bPxRfiCYEXAMPLEKEY'].join('/'),
        region: 'us-east-1',
        service: 'iam',
      },
      new Date('2015-08-30T12:36:00Z'),
    );
    expect(headers['authorization']).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/iam/aws4_request, SignedHeaders=content-type;host;x-amz-date, Signature=5d672d79c15b13162d9279b0855cfba6789a8edb4c82c400e06b5924a6f2b5d7',
    );
  });
});

describe('what a picture shows', () => {
  it.each([
    [[], 'ok'],
    [[{ Name: 'Alcohol', Confidence: 99 }], 'ok'],
    [[{ Name: 'Explicit Nudity', ParentName: 'Explicit', Confidence: 97 }], 'refuse'],
    [[{ Name: 'Explicit Nudity', ParentName: 'Explicit', Confidence: 80 }], 'hold'],
    [[{ Name: 'Weapons', ParentName: 'Violence', Confidence: 88 }], 'hold'],
    [[{ Name: 'Weapons', ParentName: 'Violence', Confidence: 61 }], 'ok'],
  ])('%j', (labels, verdict) => {
    expect(judgeLabels(labels).verdict).toBe(verdict);
  });
});

describe('Rekognition', () => {
  const env = {
    AWS_REKOGNITION_REGION: 'us-east-1',
    AWS_REKOGNITION_KEY_ID: 'id',
    AWS_REKOGNITION_SECRET: 'secret',
  };
  const answers = (status: number, body: object) =>
    (() => Promise.resolve(Response.json(body, { status }))) as unknown as typeof fetch;
  it('never treats a failed check as fine', async () => {
    const look = (status: number, body: object) =>
      rekognition(env, answers(status, body)).look(new Uint8Array(3), 'x');
    await expect(look(500, {})).rejects.toThrow();
    await expect(look(200, {})).rejects.toThrow();
    expect(await look(400, { __type: 'InvalidImageFormatException' })).toMatchObject({
      verdict: 'hold',
    });
    expect(await look(200, { ModerationLabels: [] })).toEqual({ verdict: 'ok', why: null });
  });
});
