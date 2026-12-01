import { DataSource } from 'typeorm';
import { readPort } from '../config';
import { entities } from './entities';
import { InitialSchema1795883200000 } from './migrations/initial-schema';
import { AddDemoFlag1795900000000 } from './migrations/add-demo-flag';
import { AddJudgeContract1796000000000 } from './migrations/add-judge-contract';

export function makeDatabase(database = 'shortus_judge') {
  return new DataSource({
    type: 'postgres',
    host: '127.0.0.1',
    port: readPort('DB_PORT', 55432),
    username: 'shortus_judge',
    password: 'shortus_local',
    database,
    entities,
    synchronize: false,
    uuidExtension: 'pgcrypto',
    installExtensions: false,
    migrations: [InitialSchema1795883200000, AddDemoFlag1795900000000, AddJudgeContract1796000000000],
    migrationsRun: true,
  });
}
