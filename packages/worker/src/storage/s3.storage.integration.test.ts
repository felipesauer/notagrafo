import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { S3Client, CreateBucketCommand } from '@aws-sdk/client-s3';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';
import { S3XmlStorage } from './s3.storage.js';

// A imagem minio/minio saiu do Docker Hub, então o teste usa o S3Mock da Adobe,
// um servidor compatível com S3 que aceita qualquer credencial.
const S3MOCK_IMAGE = 'adobe/s3mock:5.2.3';
const S3MOCK_PORT = 9090;

let container: StartedTestContainer;
let storage: S3XmlStorage;

const BUCKET = 'notagrafo';
const CHAVE = '35200114200166000187550010000000071234567890';

beforeAll(async () => {
    container = await new GenericContainer(S3MOCK_IMAGE)
        .withExposedPorts(S3MOCK_PORT)
        .withWaitStrategy(Wait.forHttp('/', S3MOCK_PORT).forStatusCodeMatching((code) => code < 500))
        .start();
    const endpoint = `http://${container.getHost()}:${container.getMappedPort(S3MOCK_PORT)}`;
    const creds = { accessKeyId: 'teste', secretAccessKey: 'teste' };

    // cria o bucket antes de usar
    const client = new S3Client({
        endpoint,
        region: 'us-east-1',
        forcePathStyle: true,
        credentials: creds,
    });
    await client.send(new CreateBucketCommand({ Bucket: BUCKET }));

    storage = new S3XmlStorage({
        bucket: BUCKET,
        endpoint,
        region: 'us-east-1',
        forcePathStyle: true,
        accessKeyId: creds.accessKeyId,
        secretAccessKey: creds.secretAccessKey,
    });
}, 120_000);

afterAll(async () => {
    await container?.stop();
});

describe('S3XmlStorage (servidor S3 real)', () => {
    it('salva e recupera o XML', async () => {
        const xml = '<NFe>conteudo s3</NFe>';
        const ref = await storage.save(CHAVE, xml);
        expect(ref).toBe(`s3://${BUCKET}/${CHAVE}.xml`);

        const lido = await storage.get(CHAVE);
        expect(lido.toString('utf8')).toBe(xml);
    });

    it('exists reflete a presença do objeto', async () => {
        expect(await storage.exists('11111111111111111111111111111111111111111111')).toBe(false);
        await storage.save(CHAVE, '<x/>');
        expect(await storage.exists(CHAVE)).toBe(true);
    });
});
