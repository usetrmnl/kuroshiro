import type { MigrationInterface, QueryRunner } from 'typeorm'

export class AddMcpEnabled1787450000000 implements MigrationInterface {
  name = 'AddMcpEnabled1787450000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "instance_settings" ADD "mcpEnabled" boolean`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "instance_settings" DROP COLUMN "mcpEnabled"`)
  }
}
