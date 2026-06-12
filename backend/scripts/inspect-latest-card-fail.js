const { PrismaClient } = require('@prisma/client');

async function main() {
  const prisma = new PrismaClient();
  try {
    const latest = await prisma.parserJob.findFirst({
      where: {
        status: 'FAILED',
        uploadedFile: {
          uploadType: 'CARD_CSV',
        },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        uploadedFile: {
          select: {
            id: true,
            corporationId: true,
            originalFileName: true,
            mimeType: true,
            createdAt: true,
          },
        },
        failedRowRecords: {
          orderBy: { rowNumber: 'asc' },
          take: 20,
        },
      },
    });

    if (!latest) {
      console.log('No failed CARD_CSV job found.');
      return;
    }

    console.log(
      JSON.stringify(
        {
          jobId: latest.id,
          status: latest.status,
          parsedRows: latest.parsedRows,
          failedRows: latest.failedRows,
          errorDetails: latest.errorDetails,
          uploadedFile: latest.uploadedFile,
          failedRowRecords: latest.failedRowRecords.map((r) => ({
            rowNumber: r.rowNumber,
            errorCode: r.errorCode,
            errorMessage: r.errorMessage,
            rawPayload: r.rawPayload,
          })),
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

