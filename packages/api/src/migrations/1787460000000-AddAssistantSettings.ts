import type { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAssistantSettings1787460000000 implements MigrationInterface {
  name = 'AddAssistantSettings1787460000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "instance_settings" ADD "assistantBaseUrl" text`)
    await queryRunner.query(`ALTER TABLE "instance_settings" ADD "assistantModel" text`)
    await queryRunner.query(`ALTER TABLE "instance_settings" ADD "assistantApiKey" text`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "instance_settings" DROP COLUMN "assistantApiKey"`)
    await queryRunner.query(`ALTER TABLE "instance_settings" DROP COLUMN "assistantModel"`)
    await queryRunner.query(`ALTER TABLE "instance_settings" DROP COLUMN "assistantBaseUrl"`)
  }
}
